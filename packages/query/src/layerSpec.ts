/* SPDX-License-Identifier: Apache-2.0 */
import type {
  BasemapOption,
  CatchmentOption,
  LayerKind,
  LayerSpec,
  LayerStyle,
  MultiLayerMapSpec,
} from "@theodolite/core";
import { basemapFromUnknown } from "@theodolite/core";

/**
 * Untrusted-JSON validators for the `"layers"` vector-overlay stage
 * ({@link MultiLayerMapSpec} / {@link LayerSpec}).
 *
 * This lives in its own module (not in `agentPage.ts` where it was introduced,
 * nor in `spec.ts`) because BOTH untrusted entry points now consume it: the
 * read-only AgentPage overlay path (`agentPageFromUnknown`) AND the
 * QueryWorkbench dashboard-panel path (`panelSpecFromUnknown`, a `kind:
 * "layers"` panel). `agentPage.ts` imports `querySpecFromUnknown` from
 * `spec.ts`, so hanging this validator off either of those files would form a
 * `spec.ts` <-> `agentPage.ts` import cycle; a neutral leaf module is the
 * correct home for the single shared trust-boundary validator.
 */

function isLayerKind(value: unknown): value is LayerKind {
  return value === "point" || value === "line" || value === "polygon";
}

/**
 * Validate the optional presentational style of ONE overlay layer. Every
 * field is optional and independently gated, so a style object with one bad
 * field keeps its good fields rather than being dropped wholesale (the
 * renderer fills neutral per-kind defaults for whatever is absent). Returns
 * `undefined` only when NOTHING valid survives, so the caller can omit the
 * key entirely.
 */
function layerStyleFromUnknown(value: unknown): LayerStyle | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  const style: {
    fill?: string;
    stroke?: string;
    strokeWidth?: number;
    dashed?: boolean;
    pointRadius?: number;
  } = {};
  if (typeof record["fill"] === "string") {
    style.fill = record["fill"];
  }
  if (typeof record["stroke"] === "string") {
    style.stroke = record["stroke"];
  }
  if (
    typeof record["strokeWidth"] === "number" &&
    Number.isFinite(record["strokeWidth"])
  ) {
    style.strokeWidth = record["strokeWidth"];
  }
  if (typeof record["dashed"] === "boolean") {
    style.dashed = record["dashed"];
  }
  if (
    typeof record["pointRadius"] === "number" &&
    Number.isFinite(record["pointRadius"])
  ) {
    style.pointRadius = record["pointRadius"];
  }
  return Object.keys(style).length > 0 ? style : undefined;
}

/**
 * Validate ONE host-fed overlay layer. `id`/`label`/`kind` are required; the
 * `geojson` must be present AND an object (a GeoJSON FeatureCollection,
 * Feature, or geometry -- all objects), never a primitive/null/absent, since
 * the renderer hands it straight to OpenLayers' GeoJSON reader. A layer
 * failing any required check is rejected (returns `undefined`); the caller
 * drops it, mirroring how the renderer drops an individual unparseable layer
 * and shows its honest "could not be drawn" legend note.
 */
function layerSpecFromUnknown(value: unknown): LayerSpec | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  if (
    typeof record["id"] !== "string" ||
    typeof record["label"] !== "string" ||
    !isLayerKind(record["kind"])
  ) {
    return undefined;
  }
  // geojson is opaque host data, but it must at least be an object -- a
  // string/number/boolean/null/absent value can never be a GeoJSON
  // FeatureCollection|Feature|Geometry and would only throw at the reader.
  const geojson = record["geojson"];
  if (typeof geojson !== "object" || geojson === null) {
    return undefined;
  }
  const style = layerStyleFromUnknown(record["style"]);
  return {
    id: record["id"],
    label: record["label"],
    kind: record["kind"],
    geojson,
    ...(style ? { style } : {}),
    ...(typeof record["visible"] === "boolean"
      ? { visible: record["visible"] }
      : {}),
    ...(typeof record["legendSwatch"] === "string"
      ? { legendSwatch: record["legendSwatch"] }
      : {}),
    ...(typeof record["emptyNote"] === "string"
      ? { emptyNote: record["emptyNote"] }
      : {}),
    ...(typeof record["attribution"] === "string"
      ? { attribution: record["attribution"] }
      : {}),
  };
}

/**
 * Validate/normalize untrusted JSON into a {@link MultiLayerMapSpec} (the
 * `"layers"` vector-overlay stage). `layers` must be a non-empty array; each
 * entry is validated by {@link layerSpecFromUnknown} and invalid entries are
 * DROPPED (honest degradation, not whole-spec rejection). Returns `undefined`
 * when `layers` is absent/not-an-array OR when NO layer survives validation,
 * so a caller can simply omit the overlay. `basemap` reuses the shared
 * `basemapFromUnknown` (so a same-origin FirstPartyBasemap validates
 * identically to the choropleth path); `projectionCode` is an optional
 * string, defaulting at the renderer to the equal-area default.
 *
 * Exported because it is the ONLY runtime validator for the `MultiLayerMapSpec`
 * shape: PR #27 added the `"layers"` panel type + renderer but no untrusted
 * -JSON validator, so every host feeding overlay layers through untrusted
 * JSON (the AgentPage overlay path AND the dashboard-panel path) shares this
 * one.
 */
export function multiLayerMapSpecFromUnknown(
  value: unknown,
): MultiLayerMapSpec | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  if (!Array.isArray(record["layers"])) {
    return undefined;
  }
  const layers: LayerSpec[] = [];
  for (const item of record["layers"]) {
    const layer = layerSpecFromUnknown(item);
    if (layer) {
      layers.push(layer);
    }
  }
  if (layers.length === 0) {
    return undefined;
  }
  const basemap = basemapFromUnknown(record["basemap"]);
  const basemapOptions = basemapOptionsFromUnknown(record["basemapOptions"]);
  const catchmentOptions = catchmentOptionsFromUnknown(
    record["catchmentOptions"],
    layers,
  );
  return {
    layers,
    ...(basemap !== undefined ? { basemap } : {}),
    ...(basemapOptions ? { basemapOptions } : {}),
    ...(catchmentOptions ? { catchmentOptions } : {}),
    ...(typeof record["projectionCode"] === "string"
      ? { projectionCode: record["projectionCode"] }
      : {}),
  };
}

/**
 * Validate the optional {@link MultiLayerMapSpec.catchmentOptions} switcher set:
 * each entry needs a string `label` and a `layerId` that REFERENCES one of the
 * surviving overlay `layers` (an option pointing at an absent layer could never
 * be shown, so it is DROPPED). `undefined` when nothing valid survives, so the
 * key is omitted and the overlay renders with no catchment switcher.
 */
function catchmentOptionsFromUnknown(
  value: unknown,
  layers: readonly LayerSpec[],
): readonly CatchmentOption[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const layerIds = new Set(layers.map((l) => l.id));
  const out: CatchmentOption[] = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null) {
      continue;
    }
    const record = item as Record<string, unknown>;
    if (
      typeof record["label"] === "string" &&
      typeof record["layerId"] === "string" &&
      layerIds.has(record["layerId"])
    ) {
      out.push({ label: record["label"], layerId: record["layerId"] });
    }
  }
  return out.length > 0 ? out : undefined;
}

/**
 * Validate the optional {@link MultiLayerMapSpec.basemapOptions} switcher set:
 * each entry needs a string `label` and a `basemap` that survives the shared
 * `basemapFromUnknown` guard (so every option is a same-origin BasemapId — the
 * first-party `/map` rule holds through the untrusted path too). Invalid
 * entries are DROPPED; `undefined` when nothing valid survives, so the key is
 * omitted and the overlay falls back to the single `basemap`.
 */
function basemapOptionsFromUnknown(
  value: unknown,
): readonly BasemapOption[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const out: BasemapOption[] = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null) {
      continue;
    }
    const record = item as Record<string, unknown>;
    const basemap = basemapFromUnknown(record["basemap"]);
    if (typeof record["label"] === "string" && basemap !== undefined) {
      out.push({ label: record["label"], basemap });
    }
  }
  return out.length > 0 ? out : undefined;
}
