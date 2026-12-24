/* SPDX-License-Identifier: Apache-2.0 */
import { memo, useEffect, useRef } from "react";
import type {
  FeatureCollection,
  MapViewSpec,
  QueryResponse,
} from "@theodolite/core";
import { isFirstPartyBasemap } from "@theodolite/core";
import {
  classIndexOf,
  ensureEqualArea,
  extentOf,
  firstMeasureKey,
  formatClassInterval,
  hoverLabel,
  legendClasses,
  quantileBreaks,
  resolveMeasureKey,
  valuesByGeoid,
  xyzUrlForBasemap,
} from "@theodolite/geo";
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

// Number of quantile (equal-count) classes the choropleth shades into. Five is
// the long-standing default for sequential thematic maps and matches the class
// count the legend renders.
const CLASS_COUNT = 5;
// Dedicated "No data" colour: a neutral slate, deliberately OUTSIDE the blues
// ramp so an un-valued geography never reads as "lowest value" (the honesty
// contract). Both the fill and the legend row use this exact colour.
const NO_DATA_COLOR = "rgba(148, 163, 184, 0.5)";

/** Discrete swatch colour for class `index` of `total` -- a sample of the
 * sequential Blues ramp at the class midpoint, so the legend swatch and the map
 * fill for a class are identical. */
function classColor(index: number, total: number): string {
  const t = total <= 1 ? 0.6 : (index + 0.5) / total;
  return interpolateBlues(t);
}

const formatMeasure = (n: number): string =>
  Math.round(n).toLocaleString("en-US");

function paintStyle(
  response: QueryResponse,
  overlayResponse: QueryResponse | undefined,
  selectedGeoid: string | undefined,
  measure: string | undefined,
) {
  const joined = measure
    ? valuesByGeoid(response, measure)
    : new Map<string, number>();
  const boundaries = quantileBreaks(joined.values(), CLASS_COUNT);
  const classCount = Math.max(legendClasses(boundaries).length, 1);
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
    const classIndex =
      value === undefined ? -1 : classIndexOf(value, boundaries);
    // A valued geography is painted its class colour; an un-valued one (or an
    // out-of-range value) is the dedicated No-data slate, never a value band.
    const fill =
      classIndex >= 0
        ? withAlpha(classColor(classIndex, classCount), 0.78)
        : NO_DATA_COLOR;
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
  const boundaries = quantileBreaks(values.values(), CLASS_COUNT);
  const classes = legendClasses(boundaries);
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
      {classes.length && measureKey ? (
        <div
          className="legend legend-classed"
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "6px 14px",
            marginTop: 8,
            fontSize: 12,
            lineHeight: 1.4,
          }}
        >
          <span className="legend-measure" style={{ fontWeight: 600 }}>
            {measureKey}
          </span>
          <ul
            className="legend-classes"
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "4px 12px",
              margin: 0,
              padding: 0,
              listStyle: "none",
            }}
          >
            {classes.map((cls, index) => (
              <li
                key={`${cls.min}-${cls.max}-${index}`}
                className="legend-class"
                style={{ display: "flex", alignItems: "center", gap: 6 }}
              >
                <i
                  className="legend-swatch"
                  aria-hidden="true"
                  style={{
                    display: "inline-block",
                    width: 14,
                    height: 14,
                    borderRadius: 3,
                    background: classColor(index, classes.length),
                  }}
                />
                <span className="legend-interval">
                  {formatClassInterval(cls, formatMeasure)}
                </span>
              </li>
            ))}
            <li
              className="legend-class legend-nodata"
              style={{ display: "flex", alignItems: "center", gap: 6 }}
            >
              <i
                className="legend-swatch"
                aria-hidden="true"
                style={{
                  display: "inline-block",
                  width: 14,
                  height: 14,
                  borderRadius: 3,
                  background: NO_DATA_COLOR,
                }}
              />
              <span className="legend-interval">No data</span>
            </li>
          </ul>
          {overlayDomain ? (
            <span className="legend-overlay">
              {`Orange outline ${formatMeasure(overlayDomain[0])} – ${formatMeasure(overlayDomain[1])} (${overlayTitle ?? overlayKey})`}
            </span>
          ) : null}
        </div>
      ) : (
        <p className="legend" style={{ marginTop: 8, fontSize: 12 }}>
          No numeric values to color
          {overlayDomain
            ? ` · Orange outline ${formatMeasure(overlayDomain[0])} – ${formatMeasure(overlayDomain[1])} (${overlayTitle ?? overlayKey})`
            : ""}
        </p>
      )}
    </section>
  );
});
