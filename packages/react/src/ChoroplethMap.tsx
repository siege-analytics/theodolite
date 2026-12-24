/* SPDX-License-Identifier: Apache-2.0 */
import { memo, useEffect, useRef } from "react";
import type {
  FeatureCollection,
  MapViewSpec,
  QueryResponse,
} from "@theodolite/core";
import { isFirstPartyBasemap } from "@theodolite/core";
import {
  ensureEqualArea,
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
import GeoJSON from "ol/format/GeoJSON";
import TileLayer from "ol/layer/Tile";
import VectorLayer from "ol/layer/Vector";
import OlMap from "ol/Map";
import Overlay from "ol/Overlay";
import { get as getProjection } from "ol/proj";
import OSM from "ol/source/OSM";
import XYZ from "ol/source/XYZ";
import VectorSource from "ol/source/Vector";
import Circle from "ol/style/Circle";
import { Fill, Stroke, Style } from "ol/style";
import View from "ol/View";
import "ol/ol.css";

function withAlpha(color: string, alpha: number): string {
  if (color.startsWith("rgba(")) {
    return color;
  }
  if (color.startsWith("rgb(")) {
    return color.replace("rgb(", "rgba(").replace(")", `, ${alpha})`);
  }
  return color;
}

function paintStyle(
  response: QueryResponse,
  overlayResponse: QueryResponse | undefined,
  selectedGeoid: string | undefined,
  measure: string | undefined,
) {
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
  return (feature: {
    get: (key: string) => unknown;
    getGeometry?: () => { getType: () => string } | undefined;
  }) => {
    const geoid = String(feature.get("geoid") ?? "");
    const value = joined.get(geoid);
    const fill =
      ramp && value !== undefined
        ? withAlpha(ramp(value), 0.72)
        : "rgba(255,255,255,0.15)";
    const selected = geoid === selectedGeoid;
    const overlayValue = overlayJoined?.get(geoid);
    const stroke = new Stroke({
      color: selected
        ? "#111"
        : overlayValue === undefined
          ? "#334"
          : "#c2410c",
      width: selected ? 3 : overlayValue === undefined ? 1 : 3,
    });
    if (feature.getGeometry?.()?.getType() === "Point") {
      return new Style({
        image: new Circle({
          radius: selected ? 10 : 7,
          fill: new Fill({ color: fill }),
          stroke,
        }),
      });
    }
    return new Style({
      fill: new Fill({ color: fill }),
      stroke,
    });
  };
}

function tileLayerFor(basemap: MapViewSpec["basemap"]): TileLayer | undefined {
  if (basemap === "none") {
    return undefined;
  }
  const tileUrl = xyzUrlForBasemap(basemap);
  if (tileUrl === undefined) {
    return undefined;
  }
  if (basemap === "osm") {
    return new TileLayer({ source: new OSM() });
  }
  // A first-party same-origin raster tileset: same XYZ layer as osm-hot, but
  // the host's own endpoint and attribution (the host bakes brand styling
  // into the tiles it serves). No external tile host is contacted.
  if (isFirstPartyBasemap(basemap)) {
    return new TileLayer({
      source: new XYZ({
        url: tileUrl,
        ...(basemap.attribution !== undefined
          ? { attributions: basemap.attribution }
          : {}),
      }),
    });
  }
  // osm-hot (external).
  return new TileLayer({
    source: new XYZ({
      url: tileUrl,
      attributions: "© OpenStreetMap contributors",
    }),
  });
}

export const ChoroplethMap = memo(function ChoroplethMap({
  features,
  response,
  projectionCode,
  selectedGeoid,
  mapView = { basemap: "osm" },
  overlayResponse,
  overlayTitle,
  onSelect,
}: {
  readonly features: FeatureCollection;
  readonly response: QueryResponse;
  readonly projectionCode: string;
  readonly selectedGeoid?: string | undefined;
  readonly mapView?: MapViewSpec;
  readonly overlayResponse?: QueryResponse;
  readonly overlayTitle?: string;
  readonly onSelect?: (geoid: string | undefined) => void;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<OlMap | null>(null);
  const vectorRef = useRef<VectorLayer<VectorSource> | null>(null);
  const tileRef = useRef<TileLayer | null>(null);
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
  const domain = extentOf(values);
  const overlayKey = overlayResponse
    ? firstMeasureKey(overlayResponse)
    : undefined;
  const overlayDomain =
    overlayResponse && overlayKey
      ? extentOf(valuesByGeoid(overlayResponse, overlayKey))
      : undefined;

  useEffect(() => {
    const target = hostRef.current;
    if (!target) {
      return;
    }
    const code = ensureEqualArea(projectionCode);
    const projection = getProjection(code) ?? getProjection("EPSG:3857");
    if (!projection) {
      return;
    }
    const source = new VectorSource({
      features: new GeoJSON().readFeatures(features, {
        dataProjection: "EPSG:4326",
        featureProjection: projection,
      }),
    });
    const layer = new VectorLayer({ source });
    const map = new OlMap({
      target,
      layers: [layer],
      view: new View({ projection, zoom: 5 }),
    });
    map.on("click", (event) => {
      const handler = onSelectRef.current;
      if (!handler) {
        return;
      }
      const hit = map.forEachFeatureAtPixel(event.pixel, (feature) => feature);
      const geoid = hit ? String(hit.get("geoid") ?? "") : "";
      if (!geoid) {
        handler(undefined);
        return;
      }
      handler(geoid === selectedRef.current ? undefined : geoid);
    });
    const bubble = document.createElement("div");
    bubble.className = "map-hover";
    const hover = new Overlay({
      element: bubble,
      offset: [0, -8],
      positioning: "bottom-center",
      stopEvent: false,
    });
    map.addOverlay(hover);
    map.on("pointermove", (event) => {
      if (event.dragging) {
        hover.setPosition(undefined);
        return;
      }
      const hit = map.forEachFeatureAtPixel(event.pixel, (feature) => feature);
      const targetEl = map.getTargetElement();
      if (!hit) {
        hover.setPosition(undefined);
        if (targetEl) {
          targetEl.style.cursor = "";
        }
        return;
      }
      if (targetEl) {
        targetEl.style.cursor = "pointer";
      }
      const geoid = String(hit.get("geoid") ?? "");
      const name = String(hit.get("name") ?? geoid);
      bubble.textContent = hoverLabel(
        name,
        measureKeyRef.current,
        valuesRef.current.get(geoid),
      );
      hover.setPosition(event.coordinate);
    });
    const extent = source.getExtent();
    if (extent && extent.every((value) => Number.isFinite(value))) {
      map.getView().fit(extent, { padding: [24, 24, 24, 24], maxZoom: 10 });
    }
    mapRef.current = map;
    vectorRef.current = layer;
    return () => {
      map.setTarget(undefined);
      mapRef.current = null;
      vectorRef.current = null;
      tileRef.current = null;
    };
  }, [features, projectionCode]);

  useEffect(() => {
    vectorRef.current?.setStyle(
      paintStyle(response, overlayResponse, selectedGeoid, measureKey),
    );
  }, [overlayResponse, response, selectedGeoid, measureKey]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }
    if (tileRef.current) {
      map.removeLayer(tileRef.current);
      tileRef.current = null;
    }
    const next = tileLayerFor(mapView.basemap);
    if (next) {
      map.getLayers().insertAt(0, next);
      tileRef.current = next;
    }
  }, [mapView.basemap, features, projectionCode]);

  useEffect(() => {
    const view = mapRef.current?.getView();
    if (!view || mapView.zoom === undefined) {
      return;
    }
    view.setZoom(mapView.zoom);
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
