/* SPDX-License-Identifier: Apache-2.0 */
import { memo, useEffect, useMemo, useRef, useState } from "react";
import type {
  BasemapId,
  BasemapOption,
  CatchmentOption,
  LayerSpec,
} from "@theodolite/core";
import {
  ensureEqualArea,
  initialLayerVisibility,
  resolveLayerStyle,
  toggleLayerVisibility,
  vectorOverlayLegendModel,
  type ResolvedLayerStyle,
} from "@theodolite/geo";
import { createEmpty, extend, isEmpty } from "ol/extent";
import GeoJSON from "ol/format/GeoJSON";
import VectorLayer from "ol/layer/Vector";
import OlMap from "ol/Map";
import Overlay from "ol/Overlay";
import { get as getProjection } from "ol/proj";
import VectorSource from "ol/source/Vector";
import Circle from "ol/style/Circle";
import { Fill, Stroke, Style } from "ol/style";
import View from "ol/View";
import "ol/ol.css";
import { basemapTileLayer } from "./basemapTileLayer";
import { OverlayLegend } from "./OverlayLegend";

/**
 * A multi-layer vector overlay: N host-fed, individually-styled GeoJSON layers
 * drawn over a basemap, with a per-layer toggle control and a CATEGORICAL
 * legend (one swatch per layer, plus honest notes for empty/undrawable
 * layers). Backs the `"layers"` panel kind.
 *
 * It reuses `ChoroplethMap`'s OpenLayers scaffolding -- equal-area projection
 * (`ensureEqualArea`), the shared `basemapTileLayer`, a hover overlay, and
 * fit-to-extent -- but, unlike the choropleth, its layers are opaque host
 * GeoJSON (a pin, a catchment polygon, a building footprint), NOT a single
 * geoid-joined dataset coloured by value.
 *
 * The legend + toggle controls are a plain-DOM subtree rendered independently
 * of the OpenLayers map, so they are testable in the node/jsdom environment
 * (which cannot mount OpenLayers) without instantiating the map.
 */

/** Map a resolved style to an OpenLayers `Style` for the given geometry kind. */
function olStyle(kind: LayerSpec["kind"], rs: ResolvedLayerStyle): Style {
  const stroke = new Stroke({
    color: rs.stroke,
    width: rs.strokeWidth,
    ...(rs.dashed ? { lineDash: [6, 6] } : {}),
  });
  if (kind === "point") {
    return new Style({
      image: new Circle({
        radius: rs.pointRadius,
        fill: new Fill({ color: rs.fill }),
        stroke,
      }),
    });
  }
  if (kind === "line") {
    return new Style({ stroke });
  }
  return new Style({ fill: new Fill({ color: rs.fill }), stroke });
}

/**
 * Build the OL vector layer for one spec layer. Returns `undefined` when the
 * GeoJSON cannot be parsed -- the caller skips it and the legend already shows
 * the layer's "could not be drawn" note, so a bad layer degrades the overlay
 * rather than throwing the whole map away.
 */
function vectorLayerFor(
  layer: LayerSpec,
  projection: ReturnType<typeof getProjection>,
  visible: boolean,
): VectorLayer<VectorSource> | undefined {
  if (!projection) {
    return undefined;
  }
  let features;
  try {
    features = new GeoJSON().readFeatures(layer.geojson as object, {
      dataProjection: "EPSG:4326",
      featureProjection: projection,
    });
  } catch {
    return undefined;
  }
  const source = new VectorSource({
    features,
    ...(layer.attribution !== undefined
      ? { attributions: layer.attribution }
      : {}),
  });
  const style = olStyle(layer.kind, resolveLayerStyle(layer.kind, layer.style));
  const vector = new VectorLayer({ source, style, visible });
  vector.set("layerId", layer.id);
  vector.set("layerLabel", layer.label);
  return vector;
}

/**
 * Apply the mutually-exclusive catchment selection to a visibility map: exactly
 * the selected option's layer is visible among the option set, the others
 * hidden — non-option layers are untouched. Pure; reused for the initial seed
 * and every selector change (the live OL-visibility effect then applies it).
 */
function withCatchmentExclusivity(
  vis: ReadonlyMap<string, boolean>,
  options: readonly CatchmentOption[],
  selectedIdx: number,
): ReadonlyMap<string, boolean> {
  if (options.length === 0) {
    return vis;
  }
  const next = new Map(vis);
  options.forEach((opt, i) => next.set(opt.layerId, i === selectedIdx));
  return next;
}

export const VectorOverlayMap = memo(function VectorOverlayMap({
  layers,
  basemap = "osm",
  basemapOptions,
  catchmentOptions,
  projectionCode = "EPSG:5070",
  onToggle,
}: {
  readonly layers: readonly LayerSpec[];
  readonly basemap?: BasemapId;
  /**
   * A selectable range of base layers (#59-C). >= 1 entry renders a basemap
   * switcher and drives the active base from it (the first option initially);
   * absent → the single `basemap` with no switcher.
   */
  readonly basemapOptions?: readonly BasemapOption[];
  /**
   * Mutually-exclusive catchment (trade-area) models (#59-C); >= 2 entries
   * render a catchment switcher. Exactly one option's layer is visible (first
   * initially); non-option layers unaffected.
   */
  readonly catchmentOptions?: readonly CatchmentOption[];
  readonly projectionCode?: string;
  /** Notified after a layer's visibility is toggled. */
  readonly onToggle?: (id: string, visible: boolean) => void;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<OlMap | null>(null);
  const layerRefs = useRef<Map<string, VectorLayer<VectorSource>>>(new Map());

  // Basemap switcher (#59-C): when options are supplied the active base is the
  // selected option (first initially); re-seed if the option set changes. With
  // no options, the single `basemap` prop is used and no control renders.
  const baseOptions = basemapOptions ?? [];
  const [baseIdx, setBaseIdx] = useState(0);
  const baseOptionsKey = baseOptions.map((o) => o.label).join("\u0000");
  useEffect(() => {
    setBaseIdx(0);
  }, [baseOptionsKey]);
  const activeBasemap =
    baseOptions.length > 0
      ? (baseOptions[Math.min(baseIdx, baseOptions.length - 1)]?.basemap ??
        basemap)
      : basemap;

  // Catchment switcher (#59-C): a mutually-exclusive trade-area-model selector.
  const catchOptions = catchmentOptions ?? [];
  const catchOptionsKey = catchOptions.map((o) => o.layerId).join("\u0000");
  const [catchIdx, setCatchIdx] = useState(0);

  const [visibility, setVisibility] = useState<ReadonlyMap<string, boolean>>(
    () =>
      withCatchmentExclusivity(initialLayerVisibility(layers), catchOptions, 0),
  );
  const visibilityRef = useRef(visibility);
  visibilityRef.current = visibility;

  // Re-seed toggle state when the layer SET changes (ids added/removed).
  const layerIdsKey = layers.map((l) => l.id).join("\u0000");
  useEffect(() => {
    setCatchIdx(0);
    setVisibility(
      withCatchmentExclusivity(initialLayerVisibility(layers), catchOptions, 0),
    );
  }, [layerIdsKey, layers, catchOptionsKey]);

  const legend = useMemo(() => vectorOverlayLegendModel(layers), [layers]);

  // Mount the OpenLayers map and its vector layers. Re-runs when the layer set
  // or basemap/projection changes (the toggle path below mutates visibility
  // without re-mounting). Mirrors ChoroplethMap's single init effect.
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
    const tile = basemapTileLayer(activeBasemap);
    const built = new Map<string, VectorLayer<VectorSource>>();
    const vectorLayers: VectorLayer<VectorSource>[] = [];
    for (const layer of layers) {
      const vis = visibilityRef.current.get(layer.id) ?? layer.visible ?? true;
      const ol = vectorLayerFor(layer, projection, vis);
      if (ol) {
        built.set(layer.id, ol);
        vectorLayers.push(ol);
      }
    }
    layerRefs.current = built;
    const map = new OlMap({
      target,
      layers: [...(tile ? [tile] : []), ...vectorLayers],
      view: new View({ projection, zoom: 5 }),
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
      const hit = map.forEachFeatureAtPixel(event.pixel, (_feature, lyr) =>
        lyr ? String(lyr.get("layerLabel") ?? "") : undefined,
      );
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
      bubble.textContent = hit;
      hover.setPosition(event.coordinate);
    });

    // Fit to the combined extent of every drawn layer (e.g. the catchment),
    // falling back to the default view when nothing drew.
    const combined = createEmpty();
    for (const ol of vectorLayers) {
      const extent = ol.getSource()?.getExtent();
      if (extent && extent.every((v) => Number.isFinite(v))) {
        extend(combined, extent);
      }
    }
    if (!isEmpty(combined)) {
      map.getView().fit(combined, { padding: [24, 24, 24, 24], maxZoom: 16 });
    }

    mapRef.current = map;
    return () => {
      map.setTarget(undefined);
      mapRef.current = null;
      layerRefs.current = new Map();
    };
  }, [layerIdsKey, activeBasemap, projectionCode, layers]);

  // Apply visibility changes to the live OL layers without re-mounting.
  useEffect(() => {
    for (const [id, ol] of layerRefs.current) {
      ol.setVisible(visibility.get(id) ?? true);
    }
  }, [visibility]);

  function handleToggle(id: string): void {
    setVisibility((current) => {
      const next = toggleLayerVisibility(current, id);
      onToggle?.(id, next.get(id) ?? true);
      return next;
    });
  }

  return (
    <section className="vector-overlay">
      <div ref={hostRef} className="vector-overlay-map" />
      {baseOptions.length > 1 ? (
        <label
          className="basemap-switcher"
          style={{ display: "block", margin: "6px 0", fontSize: 13 }}
        >
          <span style={{ marginRight: 6 }}>Base map</span>
          <select
            value={Math.min(baseIdx, baseOptions.length - 1)}
            onChange={(event) => setBaseIdx(Number(event.target.value))}
          >
            {baseOptions.map((option, index) => (
              <option key={option.label} value={index}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {catchOptions.length > 1 ? (
        <label
          className="catchment-switcher"
          style={{ display: "block", margin: "6px 0", fontSize: 13 }}
        >
          <span style={{ marginRight: 6 }}>Trade area</span>
          <select
            value={Math.min(catchIdx, catchOptions.length - 1)}
            onChange={(event) => {
              const next = Number(event.target.value);
              setCatchIdx(next);
              setVisibility((current) =>
                withCatchmentExclusivity(current, catchOptions, next),
              );
            }}
          >
            {catchOptions.map((option, index) => (
              <option key={option.layerId} value={index}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <OverlayLegend
        rows={legend}
        visibility={visibility}
        onToggle={handleToggle}
      />
    </section>
  );
});
