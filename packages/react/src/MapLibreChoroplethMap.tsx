/* SPDX-License-Identifier: Apache-2.0 */
import { memo, useEffect, useRef } from "react";
import type { FeatureCollection, QueryResponse } from "@theodolite/core";
import {
  extentOf,
  firstMeasureKey,
  hoverLabel,
  legendStops,
  resolveMeasureKey,
  valuesByGeoid,
  xyzUrlForBasemap,
} from "@theodolite/geo";
import { scaleSequential } from "d3-scale";
import { interpolateBlues } from "d3-scale-chromatic";
import {
  Map as MapLibreMap,
  Popup,
  type GeoJSONSource,
  type GeoJSONSourceSpecification,
  type MapMouseEvent,
  type StyleSpecification,
} from "maplibre-gl";
import type { BasemapId } from "@theodolite/geo";
import type { ChoroplethMapProps } from "./renderer";
import "maplibre-gl/dist/maplibre-gl.css";

type SourceData = GeoJSONSourceSpecification["data"];

const SOURCE_ID = "choropleth";
const FILL_LAYER_ID = "choropleth-fill";
const LINE_LAYER_ID = "choropleth-line";
const CIRCLE_LAYER_ID = "choropleth-circle";
const PICK_LAYERS = [FILL_LAYER_ID, CIRCLE_LAYER_ID];

function withAlpha(color: string, alpha: number): string {
  if (color.startsWith("rgba(")) {
    return color;
  }
  if (color.startsWith("rgb(")) {
    return color.replace("rgb(", "rgba(").replace(")", `, ${alpha})`);
  }
  return color;
}

/**
 * Build a MapLibre style. The data (choropleth) layers are added after load
 * from the GeoJSON `features`; the only thing baked into the style here is the
 * optional underlay basemap. Theodolite's existing `BasemapId` values map onto
 * MapLibre raster sources (`osm`/`osm-hot`) or no underlay at all (`none`) --
 * MapLibre does not expand OpenLayers' `{a-c}` subdomain token, so it is
 * expanded into an explicit tiles array here.
 */
function styleForBasemap(id: BasemapId): StyleSpecification {
  const background: StyleSpecification["layers"][number] = {
    id: "background",
    type: "background",
    paint: { "background-color": "#0b0f1a" },
  };
  const template = xyzUrlForBasemap(id);
  if (id === "none" || template === undefined) {
    return { version: 8, sources: {}, layers: [background] };
  }
  const tiles = template.includes("{a-c}")
    ? ["a", "b", "c"].map((sub) => template.replace("{a-c}", sub))
    : [template];
  return {
    version: 8,
    sources: {
      basemap: {
        type: "raster",
        tiles,
        tileSize: 256,
        attribution: "© OpenStreetMap contributors",
      },
    },
    layers: [background, { id: "basemap", type: "raster", source: "basemap" }],
  };
}

/**
 * Pre-compute a per-feature fill/stroke so the paint is a plain
 * `["get", ...]` lookup rather than a data expression the caller reconstructs.
 * Mirrors `ChoroplethMap`'s OpenLayers `paintStyle` exactly (same d3
 * sequential-Blues ramp, same selected/overlay stroke rules) so the two
 * engines colour a choropleth identically; the only difference is where the
 * paint is applied (feature properties here vs. an `ol/style` function). The
 * `__`-prefixed property names are an internal paint channel, not contract.
 */
function colouredFeatures(
  features: FeatureCollection,
  response: QueryResponse,
  overlayResponse: QueryResponse | undefined,
  selectedGeoid: string | undefined,
  measure: string | undefined,
): SourceData {
  const joined = measure
    ? valuesByGeoid(response, measure)
    : new Map<string, number>();
  const span = extentOf(joined);
  const ramp =
    span === undefined
      ? undefined
      : scaleSequential(interpolateBlues).domain([span[0], span[1]]);
  const overlayMeasure = overlayResponse
    ? firstMeasureKey(overlayResponse)
    : undefined;
  const overlayJoined =
    overlayResponse && overlayMeasure
      ? valuesByGeoid(overlayResponse, overlayMeasure)
      : undefined;
  const painted = features.features.map((feature) => {
    const geoid = String(feature.properties["geoid"] ?? "");
    const value = joined.get(geoid);
    const fill =
      ramp && value !== undefined
        ? withAlpha(ramp(value), 0.72)
        : "rgba(255,255,255,0.15)";
    const selected = geoid === selectedGeoid;
    const overlayValue = overlayJoined?.get(geoid);
    const stroke = selected
      ? "#111111"
      : overlayValue === undefined
        ? "#333344"
        : "#c2410c";
    const strokeWidth = selected ? 3 : overlayValue === undefined ? 1 : 3;
    return {
      type: "Feature" as const,
      id: feature.id,
      geometry: feature.geometry,
      properties: {
        ...feature.properties,
        __fill: fill,
        __stroke: stroke,
        __strokeWidth: strokeWidth,
        __radius: selected ? 10 : 7,
      },
    };
  });
  // Single boundary cast: the engine-agnostic core geometry (readonly tuples)
  // feeds MapLibre's GeoJSON source, exactly as ChoroplethMap hands the same
  // `features` to OpenLayers' GeoJSON reader. Shape is checked above; only the
  // readonly-vs-mutable coordinate variance is erased here.
  return {
    type: "FeatureCollection",
    features: painted,
  } as unknown as SourceData;
}

function boundsOf(
  features: FeatureCollection,
): [[number, number], [number, number]] | undefined {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  const visit = (coords: unknown): void => {
    if (
      Array.isArray(coords) &&
      typeof coords[0] === "number" &&
      typeof coords[1] === "number"
    ) {
      minX = Math.min(minX, coords[0]);
      minY = Math.min(minY, coords[1]);
      maxX = Math.max(maxX, coords[0]);
      maxY = Math.max(maxY, coords[1]);
      return;
    }
    if (Array.isArray(coords)) {
      for (const child of coords) {
        visit(child);
      }
    }
  };
  for (const feature of features.features) {
    visit(feature.geometry.coordinates);
  }
  if (
    [minX, minY, maxX, maxY].every((value) => Number.isFinite(value)) &&
    minX <= maxX &&
    minY <= maxY
  ) {
    return [
      [minX, minY],
      [maxX, maxY],
    ];
  }
  return undefined;
}

/**
 * The MapLibre-GL implementation of the {@link ChoroplethRenderer} contract.
 *
 * It fills the identical {@link ChoroplethMapProps} seam as the default
 * OpenLayers `ChoroplethMap`, so a host selects between them with no change to
 * the data it passes. MapLibre renders Web-Mercator only -- it cannot draw an
 * equal-area choropleth honestly, which is why OpenLayers stays the default
 * for civic/national maps; MapLibre is the right pick for local/store-scale
 * maps a host serves from its own first-party vector/raster tiles. The
 * `projectionCode` prop is therefore accepted (contract parity) but not used.
 * The engine-agnostic geo helpers (`valuesByGeoid`, `extentOf`, `legendStops`,
 * `resolveMeasureKey`, `firstMeasureKey`, `hoverLabel`) are reused unchanged.
 */
export const MapLibreChoroplethMap = memo(function MapLibreChoroplethMap({
  features,
  response,
  selectedGeoid,
  mapView = { basemap: "osm" },
  overlayResponse,
  overlayTitle,
  onSelect,
}: ChoroplethMapProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const readyRef = useRef(false);
  const selectedRef = useRef(selectedGeoid);
  const onSelectRef = useRef(onSelect);
  const responseRef = useRef(response);
  const overlayResponseRef = useRef(overlayResponse);
  selectedRef.current = selectedGeoid;
  onSelectRef.current = onSelect;
  responseRef.current = response;
  overlayResponseRef.current = overlayResponse;

  const measureKey = resolveMeasureKey(response, mapView.measureKey);
  const values = measureKey
    ? valuesByGeoid(response, measureKey)
    : new Map<string, number>();
  const valuesRef = useRef(values);
  const measureKeyRef = useRef(measureKey);
  valuesRef.current = values;
  measureKeyRef.current = measureKey;
  const domain = extentOf(values);
  const overlayKey = overlayResponse
    ? firstMeasureKey(overlayResponse)
    : undefined;
  const overlayDomain =
    overlayResponse && overlayKey
      ? extentOf(valuesByGeoid(overlayResponse, overlayKey))
      : undefined;

  // Rebuild the map when the geometry or basemap changes -- the basemap is
  // baked into the MapLibre style, so a basemap swap is a style rebuild
  // (mirrors ChoroplethMap keying its OpenLayers construction effect on
  // features). The paint effect below re-applies the active response
  // afterwards, so no choropleth state is lost across a rebuild.
  const basemap = mapView.basemap;
  useEffect(() => {
    const target = hostRef.current;
    if (!target) {
      return;
    }
    const map = new MapLibreMap({
      container: target,
      style: styleForBasemap(basemap),
      center: [-96, 37.5],
      zoom: mapView.zoom ?? 3,
      attributionControl: false,
    });
    mapRef.current = map;
    const popup = new Popup({
      closeButton: false,
      closeOnClick: false,
      className: "map-hover",
    });

    const onLoad = (): void => {
      map.addSource(SOURCE_ID, {
        type: "geojson",
        data: colouredFeatures(
          features,
          responseRef.current,
          overlayResponseRef.current,
          selectedRef.current,
          measureKeyRef.current,
        ),
      });
      map.addLayer({
        id: FILL_LAYER_ID,
        type: "fill",
        source: SOURCE_ID,
        filter: ["!=", ["geometry-type"], "Point"],
        paint: { "fill-color": ["get", "__fill"] },
      });
      map.addLayer({
        id: LINE_LAYER_ID,
        type: "line",
        source: SOURCE_ID,
        filter: ["!=", ["geometry-type"], "Point"],
        paint: {
          "line-color": ["get", "__stroke"],
          "line-width": ["get", "__strokeWidth"],
        },
      });
      map.addLayer({
        id: CIRCLE_LAYER_ID,
        type: "circle",
        source: SOURCE_ID,
        filter: ["==", ["geometry-type"], "Point"],
        paint: {
          "circle-color": ["get", "__fill"],
          "circle-radius": ["get", "__radius"],
          "circle-stroke-color": ["get", "__stroke"],
          "circle-stroke-width": ["get", "__strokeWidth"],
        },
      });
      readyRef.current = true;
      const bounds = boundsOf(features);
      if (bounds) {
        map.fitBounds(bounds, { padding: 24, maxZoom: 10, animate: false });
      }
    };
    map.on("load", onLoad);

    map.on("click", (event: MapMouseEvent) => {
      const handler = onSelectRef.current;
      if (!handler) {
        return;
      }
      const hit = map.queryRenderedFeatures(event.point, {
        layers: PICK_LAYERS,
      })[0];
      const geoid = hit ? String(hit.properties?.["geoid"] ?? "") : "";
      if (!geoid) {
        handler(undefined);
        return;
      }
      handler(geoid === selectedRef.current ? undefined : geoid);
    });

    map.on("mousemove", (event: MapMouseEvent) => {
      const hit = map.queryRenderedFeatures(event.point, {
        layers: PICK_LAYERS,
      })[0];
      const canvas = map.getCanvas();
      if (!hit) {
        popup.remove();
        canvas.style.cursor = "";
        return;
      }
      canvas.style.cursor = "pointer";
      const geoid = String(hit.properties?.["geoid"] ?? "");
      const name = String(hit.properties?.["name"] ?? geoid);
      popup
        .setLngLat(event.lngLat)
        .setText(
          hoverLabel(name, measureKeyRef.current, valuesRef.current.get(geoid)),
        )
        .addTo(map);
    });

    return () => {
      readyRef.current = false;
      popup.remove();
      map.remove();
      mapRef.current = null;
    };
    // Deps are intentionally only [features, basemap]: response/overlay/
    // selection/measure are read through refs inside onLoad and re-applied by
    // the paint effect below, so only geometry and basemap force a rebuild
    // (mirrors ChoroplethMap's own construction-effect dependency choice).
  }, [features, basemap]);

  // Re-apply the choropleth paint when the response, overlay, selection or
  // measure changes -- the layers read `__fill`/`__stroke`/... straight off
  // the source features, so a repaint is a single `setData` with freshly
  // coloured features. Guarded on readyRef so it is a no-op until the style
  // (and therefore the source) has loaded.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) {
      return;
    }
    const source = map.getSource<GeoJSONSource>(SOURCE_ID);
    source?.setData(
      colouredFeatures(
        features,
        response,
        overlayResponse,
        selectedGeoid,
        measureKey,
      ),
    );
  }, [features, response, overlayResponse, selectedGeoid, measureKey]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || mapView.zoom === undefined) {
      return;
    }
    map.setZoom(mapView.zoom);
  }, [mapView.zoom]);

  return (
    <section>
      <div ref={hostRef} className="choropleth" />
      <p className="legend">
        {domain && measureKey ? (
          <>
            <span>{measureKey}</span>
            <span className="legend-ramp">
              {legendStops(domain).map((stop) => {
                const span = domain[1] - domain[0];
                const t = span === 0 ? 0 : (stop - domain[0]) / span;
                return (
                  <i
                    key={stop}
                    className="legend-swatch"
                    style={{ background: interpolateBlues(t) }}
                    title={String(Math.round(stop))}
                  />
                );
              })}
            </span>
            <span>
              {Math.round(domain[0])} to {Math.round(domain[1])}
            </span>
          </>
        ) : (
          "No numeric values to color"
        )}
        {overlayDomain
          ? ` · Orange outline ${Math.round(overlayDomain[0])} to ${Math.round(overlayDomain[1])} (${overlayTitle ?? overlayKey})`
          : ""}
      </p>
    </section>
  );
});
