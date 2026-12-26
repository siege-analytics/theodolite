/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Pure (no OpenLayers, no d3) support for the multi-layer vector overlay
 * (`VectorOverlayMap`): per-layer render state, resolved styling with neutral
 * per-kind defaults, and a CATEGORICAL legend model (one swatch per named
 * layer, plus honest empty notes).
 *
 * Why this exists separately from the choropleth legend (`classes.ts`): a
 * choropleth legend is value *quantile classes* with boundary inclusivity; a
 * vector overlay's legend is *categorical* -- one entry per layer, no value
 * bands, no boundary rule. Different concept, different code path. Keeping the
 * decisions (render state, swatch colour, resolved style values) pure here lets
 * them be unit-tested in the node test environment, which cannot mount
 * OpenLayers; the React renderer maps a resolved style onto an OL `Style`.
 */

import type { LayerKind, LayerSpec, LayerStyle } from "@theodolite/core";

/**
 * Whether a layer has renderable geometry.
 * - `"failed"`: the `geojson` is missing or not a recognizable GeoJSON object
 *   (FeatureCollection / Feature / geometry) -- it cannot be drawn at all.
 * - `"empty"`: a well-formed GeoJSON object that carries no renderable feature
 *   (an empty FeatureCollection, or a feature/collection whose geometry is
 *   `null`). The layer is honest-but-blank; the legend shows its `emptyNote`.
 * - `"ready"`: at least one renderable feature.
 */
export type LayerRenderState = "ready" | "empty" | "failed";

const GEOMETRY_TYPES: ReadonlySet<string> = new Set([
  "Point",
  "MultiPoint",
  "LineString",
  "MultiLineString",
  "Polygon",
  "MultiPolygon",
  "GeometryCollection",
]);

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** A GeoJSON geometry object with a non-empty, recognized geometry. */
function isRenderableGeometry(value: unknown): boolean {
  if (!isObject(value)) {
    return false;
  }
  const type = value["type"];
  if (typeof type !== "string" || !GEOMETRY_TYPES.has(type)) {
    return false;
  }
  if (type === "GeometryCollection") {
    const geometries = value["geometries"];
    return Array.isArray(geometries) && geometries.some(isRenderableGeometry);
  }
  const coordinates = value["coordinates"];
  return Array.isArray(coordinates) && coordinates.length > 0;
}

/** A GeoJSON Feature with a renderable geometry. */
function isRenderableFeature(value: unknown): boolean {
  return (
    isObject(value) &&
    value["type"] === "Feature" &&
    isRenderableGeometry(value["geometry"])
  );
}

/**
 * Classify a layer's inline GeoJSON. Structural only -- it never imports OL and
 * never mutates; it answers "would this draw anything?" so the legend can be
 * honest about empty vs broken layers rather than silently dropping them.
 */
export function layerRenderState(
  layer: Pick<LayerSpec, "geojson">,
): LayerRenderState {
  const geojson = layer.geojson;
  if (!isObject(geojson)) {
    return "failed";
  }
  const type = geojson["type"];
  if (type === "FeatureCollection") {
    const features = geojson["features"];
    if (!Array.isArray(features)) {
      return "failed";
    }
    return features.some(isRenderableFeature) ? "ready" : "empty";
  }
  if (type === "Feature") {
    return isRenderableGeometry(geojson["geometry"]) ? "ready" : "empty";
  }
  if (typeof type === "string" && GEOMETRY_TYPES.has(type)) {
    return isRenderableGeometry(geojson) ? "ready" : "empty";
  }
  return "failed";
}

/** Fully-resolved style values (no `undefined`) for one layer. */
export interface ResolvedLayerStyle {
  readonly fill: string;
  readonly stroke: string;
  readonly strokeWidth: number;
  readonly dashed: boolean;
  readonly pointRadius: number;
}

/**
 * Neutral per-kind defaults. The host normally supplies an explicit `style`;
 * these keep an unstyled layer legible (and the three kinds visually distinct)
 * without pulling in any brand palette -- theodolite is brand-agnostic.
 */
const DEFAULTS: Readonly<Record<LayerKind, ResolvedLayerStyle>> = {
  point: {
    fill: "#1d4ed8",
    stroke: "#ffffff",
    strokeWidth: 2,
    dashed: false,
    pointRadius: 7,
  },
  line: {
    fill: "rgba(0,0,0,0)",
    stroke: "#c2410c",
    strokeWidth: 3,
    dashed: false,
    pointRadius: 7,
  },
  polygon: {
    fill: "rgba(29,78,216,0.15)",
    stroke: "#1d4ed8",
    strokeWidth: 1,
    dashed: false,
    pointRadius: 7,
  },
};

/**
 * Merge a layer's optional {@link LayerStyle} over the per-kind defaults into a
 * concrete {@link ResolvedLayerStyle}. Pure: the React layer maps the result
 * onto an OpenLayers `Style`.
 */
export function resolveLayerStyle(
  kind: LayerKind,
  style?: LayerStyle,
): ResolvedLayerStyle {
  const base = DEFAULTS[kind];
  return {
    fill: style?.fill ?? base.fill,
    stroke: style?.stroke ?? base.stroke,
    strokeWidth: style?.strokeWidth ?? base.strokeWidth,
    dashed: style?.dashed ?? base.dashed,
    pointRadius: style?.pointRadius ?? base.pointRadius,
  };
}

/**
 * The legend swatch colour for a layer: an explicit `legendSwatch` wins; else
 * the most representative resolved colour for the kind -- fill for a polygon or
 * point marker, stroke for a line.
 */
export function swatchColorForLayer(layer: LayerSpec): string {
  if (layer.legendSwatch !== undefined) {
    return layer.legendSwatch;
  }
  const resolved = resolveLayerStyle(layer.kind, layer.style);
  return layer.kind === "line" ? resolved.stroke : resolved.fill;
}

/** One row of the categorical overlay legend. */
export interface OverlayLegendRow {
  readonly id: string;
  readonly label: string;
  readonly kind: LayerKind;
  readonly swatch: string;
  readonly state: LayerRenderState;
  /**
   * Set only when the row should carry a note instead of standing as a normal
   * entry: the layer's `emptyNote` (or a default) when it is empty, or a fixed
   * "could not be drawn" note when it failed. `undefined` for a ready layer.
   */
  readonly note?: string;
}

const DEFAULT_EMPTY_NOTE = "no features";
const FAILED_NOTE = "could not be drawn";

/**
 * Build the categorical legend: one row per layer, in the given order, each
 * with its swatch, render state, and an honest note for empty/failed layers.
 * An empty layer shows its own `emptyNote` when provided (e.g. "no trade area
 * derived yet"), else a neutral default -- never silently omitted.
 */
export function vectorOverlayLegendModel(
  layers: readonly LayerSpec[],
): OverlayLegendRow[] {
  return layers.map((layer) => {
    const state = layerRenderState(layer);
    const note =
      state === "failed"
        ? FAILED_NOTE
        : state === "empty"
          ? (layer.emptyNote ?? DEFAULT_EMPTY_NOTE)
          : undefined;
    return {
      id: layer.id,
      label: layer.label,
      kind: layer.kind,
      swatch: swatchColorForLayer(layer),
      state,
      ...(note !== undefined ? { note } : {}),
    };
  });
}

/**
 * Apply a toggle to a map of per-layer visibility. Pure reducer: returns a new
 * map with `id` flipped (defaulting an absent entry to the layer's initial
 * `visible`, defaulting that to `true`). Used by the renderer's toggle control.
 */
export function toggleLayerVisibility(
  current: ReadonlyMap<string, boolean>,
  id: string,
): Map<string, boolean> {
  const next = new Map(current);
  const now = current.get(id) ?? true;
  next.set(id, !now);
  return next;
}

/**
 * Initial visibility map for a layer set: each layer's `visible` (default
 * `true`). The renderer seeds its toggle state from this.
 */
export function initialLayerVisibility(
  layers: readonly LayerSpec[],
): Map<string, boolean> {
  const map = new Map<string, boolean>();
  for (const layer of layers) {
    map.set(layer.id, layer.visible ?? true);
  }
  return map;
}
