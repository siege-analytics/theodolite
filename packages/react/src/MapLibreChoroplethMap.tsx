/* SPDX-License-Identifier: Apache-2.0 */
import { memo, useEffect, useRef } from "react";
import type { BasemapId, FeatureCollection } from "@theodolite/core";
import {
  extentOf,
  hoverLabel,
  resolveMeasureKey,
  valuesByGeoid,
  xyzUrlForBasemap,
} from "@theodolite/geo";
import { scaleSequential } from "d3-scale";
import { interpolateBlues } from "d3-scale-chromatic";
import { GeoJSONSource, Map as MapLibreMap, Popup } from "maplibre-gl";
import type { ChoroplethMapProps } from "./ChoroplethMap";

/**
 * An opt-in MapLibre GL renderer with the EXACT same {@link ChoroplethMapProps}
 * contract as the default OpenLayers {@link ChoroplethMap}. A host selects it
 * per `AgentPage`'s `mapComponent` prop:
 *
 * ```tsx
 * import { MapLibreChoroplethMap } from "@theodolite/react/maplibre";
 * <AgentPage client={client} spec={spec} mapComponent={MapLibreChoroplethMap} />
 * ```
 *
 * It is exported from the dedicated `@theodolite/react/maplibre` entry (NOT the
 * package root) so hosts that keep the OpenLayers default never pull
 * `maplibre-gl` into their bundle.
 *
 * ## When to pick this over the OpenLayers default
 * OpenLayers stays the endorsed default because it renders choropleths in an
 * equal-area projection (see the design brief): honest area comparison across
 * large, differently-sized geographies (counties, states, nation). **MapLibre
 * GL is Web-Mercator-native and cannot render equal-area**, so this renderer
 * deliberately renders in Web Mercator and the `projectionCode` prop is
 * accepted (for contract parity) but does not change the projection. It is the
 * right pick for a host that is already committed to a MapLibre/vector-tile
 * basemap stack and whose maps are local enough (a metro, a trade area) that
 * Web-Mercator distortion is immaterial.
 *
 * The host is responsible for loading MapLibre's stylesheet once in its app
 * (`import "maplibre-gl/dist/maplibre-gl.css"`); it is intentionally not
 * imported here so this module stays side-effect-light for bundlers.
 */
const SOURCE = "theodolite-choropleth";
const FILL_LAYER = "theodolite-choropleth-fill";
const OUTLINE_LAYER = "theodolite-choropleth-outline";
const SELECTED_LAYER = "theodolite-choropleth-selected";
const POINT_LAYER = "theodolite-choropleth-point";
const NO_VALUE_FILL = "rgba(255,255,255,0.15)";
const SELECTED_OUTLINE = "#111";
const OUTLINE = "#334455";
// A geoid no feature can carry, so an empty selection filter matches nothing.
const NO_GEOID = "\u0000none";

function withAlpha(color: string, alpha: number): string {
  if (color.startsWith("rgba(")) {
    return color;
  }
  if (color.startsWith("rgb(")) {
    return color.replace("rgb(", "rgba(").replace(")", `, ${alpha})`);
  }
  return color;
}

/** Raster XYZ tile URLs for a basemap, expanding a `{a-c}`-style subdomain
 * token (an XYZ convention MapLibre does not itself expand) into one URL per
 * subdomain. `none`, or a basemap with no URL, yields no base tiles. The
 * first-party-basemap question is deliberately out of scope here; this mirrors
 * the OpenLayers renderer's existing external-OSM behavior for parity. */
function rasterTilesFor(basemap: BasemapId): string[] {
  const url = xyzUrlForBasemap(basemap);
  if (basemap === "none" || url === undefined) {
    return [];
  }
  const match = url.match(/\{([a-z])-([a-z])\}/);
  const token = match?.[0];
  const from = match?.[1];
  const to = match?.[2];
  if (!token || from === undefined || to === undefined) {
    return [url];
  }
  const tiles: string[] = [];
  for (let code = from.charCodeAt(0); code <= to.charCodeAt(0); code++) {
    tiles.push(url.replace(token, String.fromCharCode(code)));
  }
  return tiles;
}

/** A GeoJSON FeatureCollection with a precomputed `__fill` colour per feature,
 * so the fill layer can paint via a simple `["get", "__fill"]` lookup instead
 * of a data-join expression. Mirrors the OpenLayers renderer's `paintStyle`
 * ramp (d3 sequential Blues over the measure extent; a feature with no value
 * gets the neutral no-value fill). */
function colouredFeatures(
  features: FeatureCollection,
  values: Map<string, number>,
): FeatureCollection {
  const span = extentOf(values);
  const ramp = span
    ? scaleSequential(interpolateBlues).domain([span[0], span[1]])
    : undefined;
  return {
    type: "FeatureCollection",
    features: features.features.map((feature) => {
      const geoid = feature.properties.geoid ?? feature.id;
      const value = values.get(geoid);
      const fill =
        ramp && value !== undefined
          ? withAlpha(ramp(value), 0.72)
          : NO_VALUE_FILL;
      return {
        ...feature,
        properties: { ...feature.properties, __fill: fill },
      };
    }),
  };
}

/** The bounding box `[west, south, east, north]` of every coordinate in the
 * collection, or `undefined` when there are no finite coordinates to fit. */
function boundsOf(
  features: FeatureCollection,
): [number, number, number, number] | undefined {
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  const visit = (position: readonly number[]): void => {
    const lng = position[0];
    const lat = position[1];
    if (lng === undefined || lat === undefined) {
      return;
    }
    west = Math.min(west, lng);
    south = Math.min(south, lat);
    east = Math.max(east, lng);
    north = Math.max(north, lat);
  };
  const walk = (node: unknown): void => {
    if (!Array.isArray(node)) {
      return;
    }
    if (typeof node[0] === "number") {
      visit(node as number[]);
      return;
    }
    for (const child of node) {
      walk(child);
    }
  };
  for (const feature of features.features) {
    walk(feature.geometry.coordinates);
  }
  if (
    !Number.isFinite(west) ||
    !Number.isFinite(south) ||
    !Number.isFinite(east) ||
    !Number.isFinite(north)
  ) {
    return undefined;
  }
  return [west, south, east, north];
}

export const MapLibreChoroplethMap = memo(function MapLibreChoroplethMap({
  features,
  response,
  selectedGeoid,
  mapView = { basemap: "osm" },
  onSelect,
}: ChoroplethMapProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const loadedRef = useRef(false);
  const selectedRef = useRef(selectedGeoid);
  const onSelectRef = useRef(onSelect);
  selectedRef.current = selectedGeoid;
  onSelectRef.current = onSelect;

  const measureKey = resolveMeasureKey(response, mapView.measureKey);
  const values = measureKey
    ? valuesByGeoid(response, measureKey)
    : new Map<string, number>();
  const valuesRef = useRef(values);
  const measureKeyRef = useRef(measureKey);
  valuesRef.current = values;
  measureKeyRef.current = measureKey;

  const basemap = mapView.basemap;

  // Create the map once per basemap (a basemap switch rebuilds the base
  // style). Data and selection are updated on the live map by the effects
  // below, so neither recreates it.
  useEffect(() => {
    const target = hostRef.current;
    if (!target) {
      return;
    }
    const tiles = rasterTilesFor(basemap);
    const map = new MapLibreMap({
      container: target,
      attributionControl: tiles.length > 0 ? {} : false,
      style: {
        version: 8,
        sources:
          tiles.length > 0
            ? {
                basemap: {
                  type: "raster",
                  tiles,
                  tileSize: 256,
                  attribution: "© OpenStreetMap contributors",
                },
              }
            : {},
        layers:
          tiles.length > 0
            ? [{ id: "basemap", type: "raster", source: "basemap" }]
            : [{ id: "background", type: "background", paint: {} }],
      },
      center: [0, 0],
      zoom: mapView.zoom ?? 1,
    });
    mapRef.current = map;

    map.on("load", () => {
      loadedRef.current = true;
      map.addSource(SOURCE, {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: FILL_LAYER,
        type: "fill",
        source: SOURCE,
        filter: ["!=", ["geometry-type"], "Point"],
        paint: {
          "fill-color": ["coalesce", ["get", "__fill"], NO_VALUE_FILL],
          "fill-opacity": 1,
        },
      });
      map.addLayer({
        id: OUTLINE_LAYER,
        type: "line",
        source: SOURCE,
        filter: ["!=", ["geometry-type"], "Point"],
        paint: { "line-color": OUTLINE, "line-width": 1 },
      });
      map.addLayer({
        id: SELECTED_LAYER,
        type: "line",
        source: SOURCE,
        filter: ["==", ["get", "geoid"], selectedRef.current ?? NO_GEOID],
        paint: { "line-color": SELECTED_OUTLINE, "line-width": 3 },
      });
      map.addLayer({
        id: POINT_LAYER,
        type: "circle",
        source: SOURCE,
        filter: ["==", ["geometry-type"], "Point"],
        paint: {
          "circle-radius": 7,
          "circle-color": ["coalesce", ["get", "__fill"], NO_VALUE_FILL],
          "circle-stroke-color": OUTLINE,
          "circle-stroke-width": 1,
        },
      });
      applyData(map, colouredFeatures(features, valuesRef.current));
      const bounds = boundsOf(features);
      if (bounds) {
        map.fitBounds(bounds, { padding: 24, maxZoom: 10, animate: false });
      }
    });

    const popup = new Popup({ closeButton: false, closeOnClick: false });
    const pick = (geoid: string | undefined): void => {
      const handler = onSelectRef.current;
      if (!handler) {
        return;
      }
      if (!geoid) {
        handler(undefined);
        return;
      }
      handler(geoid === selectedRef.current ? undefined : geoid);
    };
    for (const layer of [FILL_LAYER, POINT_LAYER]) {
      map.on("click", layer, (event) => {
        const feature = event.features?.[0];
        const geoid =
          typeof feature?.properties?.geoid === "string"
            ? feature.properties.geoid
            : undefined;
        pick(geoid);
      });
      map.on("mousemove", layer, (event) => {
        const feature = event.features?.[0];
        if (!feature) {
          return;
        }
        map.getCanvas().style.cursor = "pointer";
        const geoid =
          typeof feature.properties?.geoid === "string"
            ? feature.properties.geoid
            : "";
        const name =
          typeof feature.properties?.name === "string"
            ? feature.properties.name
            : geoid;
        popup
          .setLngLat(event.lngLat)
          .setText(
            hoverLabel(
              name,
              measureKeyRef.current,
              valuesRef.current.get(geoid),
            ),
          )
          .addTo(map);
      });
      map.on("mouseleave", layer, () => {
        map.getCanvas().style.cursor = "";
        popup.remove();
      });
    }
    // A click on the base map (no feature) clears the selection, matching the
    // OpenLayers renderer.
    map.on("click", (event) => {
      const hits = map.queryRenderedFeatures(event.point, {
        layers: [FILL_LAYER, POINT_LAYER],
      });
      if (hits.length === 0) {
        pick(undefined);
      }
    });

    return () => {
      loadedRef.current = false;
      mapRef.current = null;
      popup.remove();
      map.remove();
    };
    // Only the basemap rebuilds the map; data/selection/zoom are applied live
    // by the effects below, so they are intentionally not in this dep list.
  }, [basemap]);

  // Push new data onto the live source whenever the response or measure
  // changes, and refit the view to the new geometry.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loadedRef.current) {
      return;
    }
    applyData(map, colouredFeatures(features, values));
    const bounds = boundsOf(features);
    if (bounds) {
      map.fitBounds(bounds, { padding: 24, maxZoom: 10, animate: false });
    }
  }, [features, response, measureKey, values]);

  // Re-filter the selected-outline layer when the cross-filter selection
  // changes -- no map rebuild.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loadedRef.current) {
      return;
    }
    map.setFilter(SELECTED_LAYER, [
      "==",
      ["get", "geoid"],
      selectedGeoid ?? NO_GEOID,
    ]);
  }, [selectedGeoid]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || mapView.zoom === undefined) {
      return;
    }
    map.setZoom(mapView.zoom);
  }, [mapView.zoom]);

  return <div ref={hostRef} className="choropleth" />;
});

/** Narrow the source to a GeoJSON source and replace its data. The data is
 * our contract `FeatureCollection` (plus the injected `__fill` property); it
 * is structurally a GeoJSON FeatureCollection, cast through `unknown` because
 * the contract's geometry coordinates are `readonly` where MapLibre's GeoJSON
 * typings are mutable. */
function applyData(map: MapLibreMap, data: FeatureCollection): void {
  const source = map.getSource(SOURCE);
  if (source instanceof GeoJSONSource) {
    source.setData(data as unknown as Parameters<GeoJSONSource["setData"]>[0]);
  }
}
