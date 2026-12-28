/* SPDX-License-Identifier: Apache-2.0 */
import { memo, useEffect, useMemo, useRef, useState } from "react";
import type {
  BasemapId,
  BasemapOption,
  CatchmentOption,
  FeatureCollection,
  LayerSpec,
  QueryResponse,
} from "@theodolite/core";
import {
  breaksFor,
  ensureEqualArea,
  initialLayerVisibility,
  legendClasses,
  resolveLayerStyle,
  resolveMeasureKey,
  toggleLayerVisibility,
  valuesByGeoid,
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
import { ChoroplethLegend } from "./ChoroplethLegend";
import {
  DEFAULT_CHOROPLETH_PAINT,
  paintStyle,
  type ChoroplethPaintOptions,
} from "./choroplethPaint";
import { LayerControlPanel } from "./LayerControlPanel";

/**
 * An optional choropleth BASE layer (#4275): the store's demographics
 * (geoid→value) tract map, drawn as the BOTTOM vector layer beneath the host
 * overlays on this one equal-area canvas. `features` are the boundary polygons
 * (keyed by `geoid`), `response` the per-geoid values, `measureKey` the value
 * column. Absent ⇒ a plain overlay map (today's behaviour, unchanged).
 */
export interface ChoroplethBase {
  readonly features: FeatureCollection;
  readonly response: QueryResponse;
  readonly measureKey?: string | undefined;
}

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
  choropleth,
  choroplethPaint,
  onToggle,
}: {
  readonly layers: readonly LayerSpec[];
  /**
   * An optional choropleth base layer drawn BENEATH the overlays on this same
   * canvas (#4275). Lets a store's demographics render under its store
   * pin/trade-area/competitor overlays in one map instead of a separate region.
   */
  readonly choropleth?: ChoroplethBase;
  /**
   * Classification + colour options for the choropleth base (#4206 v3): breaks
   * method (quantile | equalInterval), class count, and colour ramp. Omitted
   * fields fall back to the defaults, so an un-configured base is unchanged.
   */
  readonly choroplethPaint?: ChoroplethPaintOptions;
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
  // A11 (perf): read the current layer specs through a ref inside the effects
  // below, so a fresh-but-equal `layers` array on a re-render does NOT re-run
  // them (the init effect full-remounts the OL map). `layerIdsKey` — the stable
  // content key — is the real trigger; `layers` identity is deliberately NOT a dep.
  const layersRef = useRef(layers);
  layersRef.current = layers;

  // Re-seed toggle state when the layer SET changes (ids added/removed).
  const layerIdsKey = layers.map((l) => l.id).join("\u0000");
  useEffect(() => {
    setCatchIdx(0);
    setVisibility(
      withCatchmentExclusivity(
        initialLayerVisibility(layersRef.current),
        catchOptions,
        0,
      ),
    );
    // `layers` identity intentionally omitted (A11) — layerIdsKey is the trigger.
  }, [layerIdsKey, catchOptionsKey]);

  const legend = useMemo(() => vectorOverlayLegendModel(layers), [layers]);

  // The choropleth base layer's classed legend (quantile classes + No-data),
  // rendered via the SAME ChoroplethLegend the standalone map uses. Absent when
  // there is no choropleth base.
  const choroplethLegend = useMemo(() => {
    if (!choropleth) {
      return undefined;
    }
    const measureKey = resolveMeasureKey(
      choropleth.response,
      choropleth.measureKey,
    );
    const values = measureKey
      ? valuesByGeoid(choropleth.response, measureKey)
      : new Map<string, number>();
    const method = choroplethPaint?.method ?? DEFAULT_CHOROPLETH_PAINT.method;
    const count =
      choroplethPaint?.classCount ?? DEFAULT_CHOROPLETH_PAINT.classCount;
    return {
      measureKey,
      classes: legendClasses(breaksFor(method, values.values(), count)),
      ramp: choroplethPaint?.ramp ?? DEFAULT_CHOROPLETH_PAINT.ramp,
    };
  }, [choropleth, choroplethPaint]);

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
    for (const layer of layersRef.current) {
      const vis = visibilityRef.current.get(layer.id) ?? layer.visible ?? true;
      const ol = vectorLayerFor(layer, projection, vis);
      if (ol) {
        built.set(layer.id, ol);
        vectorLayers.push(ol);
      }
    }
    layerRefs.current = built;
    // Optional choropleth BASE layer (#4275): the geoid→value demographics map,
    // drawn BENEATH the overlays (above the basemap tile) on this same canvas.
    // Styled by the SHARED choropleth paint so it matches the standalone
    // ChoroplethMap exactly. A bad FeatureCollection degrades to no base layer
    // (the overlays still render), never a thrown map.
    let choroplethLayer: VectorLayer<VectorSource> | undefined;
    if (choropleth) {
      const measure = resolveMeasureKey(
        choropleth.response,
        choropleth.measureKey,
      );
      let baseFeatures;
      try {
        baseFeatures = new GeoJSON().readFeatures(
          choropleth.features as object,
          { dataProjection: "EPSG:4326", featureProjection: projection },
        );
      } catch {
        baseFeatures = undefined;
      }
      if (baseFeatures) {
        choroplethLayer = new VectorLayer({
          source: new VectorSource({ features: baseFeatures }),
          style: paintStyle(
            choropleth.response,
            undefined,
            undefined,
            measure,
            choroplethPaint,
          ),
        });
      }
    }
    const map = new OlMap({
      target,
      layers: [
        ...(tile ? [tile] : []),
        ...(choroplethLayer ? [choroplethLayer] : []),
        ...vectorLayers,
      ],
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

    // Fit to the combined extent of every drawn layer, INCLUDING the choropleth
    // base (its tracts frame the demographics context; a store's overlays alone
    // would zoom in far too tight). Falls back to the default view when nothing
    // drew.
    const combined = createEmpty();
    for (const ol of [
      ...(choroplethLayer ? [choroplethLayer] : []),
      ...vectorLayers,
    ]) {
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
    // `layers` identity intentionally omitted (A11): a fresh-but-equal array
    // must not full-remount the OL map. layerIdsKey is the content trigger; the
    // current specs are read via layersRef.current above. `choropleth` (#76's
    // base layer) is kept as a dep so a base-layer change still re-mounts.
  }, [layerIdsKey, activeBasemap, projectionCode, choropleth, choroplethPaint]);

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
      {choroplethLegend ? (
        <ChoroplethLegend
          measureKey={choroplethLegend.measureKey}
          classes={choroplethLegend.classes}
          ramp={choroplethLegend.ramp}
        />
      ) : null}
      <LayerControlPanel
        baseOptions={baseOptions}
        baseIdx={baseIdx}
        onBaseChange={setBaseIdx}
        catchOptions={catchOptions}
        catchIdx={catchIdx}
        onCatchChange={(next) => {
          setCatchIdx(next);
          setVisibility((current) =>
            withCatchmentExclusivity(current, catchOptions, next),
          );
        }}
        legend={legend}
        visibility={visibility}
        onToggle={handleToggle}
      />
    </section>
  );
});
