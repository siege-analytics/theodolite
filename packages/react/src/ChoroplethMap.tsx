/* SPDX-License-Identifier: Apache-2.0 */
import { memo, useEffect, useRef } from "react";
import type {
  FeatureCollection,
  MapViewSpec,
  QueryResponse,
} from "@theodolite/core";
import {
  ensureEqualArea,
  extentOf,
  firstMeasureKey,
  hoverLabel,
  legendClasses,
  quantileBreaks,
  resolveMeasureKey,
  valuesByGeoid,
} from "@theodolite/geo";
import GeoJSON from "ol/format/GeoJSON";
import type BaseLayer from "ol/layer/Base";
import VectorLayer from "ol/layer/Vector";
import OlMap from "ol/Map";
import Overlay from "ol/Overlay";
import { get as getProjection } from "ol/proj";
import VectorSource from "ol/source/Vector";
import View from "ol/View";
import "ol/ol.css";
import { basemapTileLayer } from "./basemapTileLayer";
import { BivariateLegend } from "./BivariateLegend";
import { ChoroplethLegend } from "./ChoroplethLegend";
import {
  bivariatePaintStyle,
  CLASS_COUNT,
  paintStyle,
} from "./choroplethPaint";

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
  const tileRef = useRef<BaseLayer | null>(null);
  const selectedRef = useRef(selectedGeoid);
  const onSelectRef = useRef(onSelect);
  selectedRef.current = selectedGeoid;
  onSelectRef.current = onSelect;

  const measureKey = resolveMeasureKey(response, mapView.measureKey);
  // Bivariate mode (#38 Tier-3): active only when a 2nd measure is set alongside
  // the primary. Then the map paints by the (measureKey, measure2) 3×3 class pair
  // and shows the 2D legend instead of the single-measure ramp.
  const measure2 =
    typeof mapView.measure2 === "string" ? mapView.measure2 : undefined;
  const bivariate = Boolean(measureKey && measure2);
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
      bivariate && measureKey && measure2
        ? bivariatePaintStyle(response, measureKey, measure2, selectedGeoid)
        : paintStyle(response, overlayResponse, selectedGeoid, measureKey),
    );
  }, [
    overlayResponse,
    response,
    selectedGeoid,
    measureKey,
    measure2,
    bivariate,
  ]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }
    if (tileRef.current) {
      map.removeLayer(tileRef.current);
      tileRef.current = null;
    }
    const next = basemapTileLayer(mapView.basemap);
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
      {bivariate && measureKey && measure2 ? (
        <BivariateLegend measure1={measureKey} measure2={measure2} />
      ) : (
        <ChoroplethLegend
          measureKey={measureKey}
          classes={classes}
          overlayDomain={overlayDomain}
          overlayTitle={overlayTitle}
          overlayKey={overlayKey}
        />
      )}
    </section>
  );
});
