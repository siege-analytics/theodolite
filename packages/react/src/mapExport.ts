/* SPDX-License-Identifier: Apache-2.0 */
import type {
  FeatureCollection,
  LayerSpec,
  MapViewSpec,
} from "@theodolite/core";
import { mapViewSpecFromUnknown } from "@theodolite/query";
import { jsPDF } from "jspdf";

/**
 * Map-export primitives for the OpenLayers map components (#82). Framework- and
 * component-agnostic on purpose: every function operates on a DOM container
 * element or plain host data, NOT on an OpenLayers `Map` instance, so a host
 * can wire export without the map components exposing their internal map
 * handle. Three capabilities: map PNG (composited OL canvas), overlay/feature
 * GeoJSON, and a shareable link encoding the curated {@link MapViewSpec}.
 */

// ---------------------------------------------------------------------------
// PNG — composite the OpenLayers layer canvases inside a map container.
// ---------------------------------------------------------------------------

/**
 * Collect the OpenLayers-rendered `<canvas>` elements inside a map container,
 * in DOM order (= layer draw order: basemap/choropleth first, overlays last).
 * OL 10's canvas renderer draws each layer to its OWN `<canvas>` under the
 * target's `.ol-layers`, so a faithful export composites them in order.
 * Zero-size canvases (a layer that drew nothing) are skipped.
 */
export function collectMapCanvases(
  container: HTMLElement,
): HTMLCanvasElement[] {
  return Array.from(container.querySelectorAll("canvas")).filter(
    (canvas): canvas is HTMLCanvasElement =>
      canvas instanceof HTMLCanvasElement &&
      canvas.width > 0 &&
      canvas.height > 0,
  );
}

/**
 * Composite a map container's OL layer canvases into one `<canvas>`, honoring
 * each layer canvas's OL CSS `matrix(...)` transform (sub-pixel layer
 * positioning) and opacity so the layers line up exactly as on screen -- the
 * canonical OL PNG-export recipe. Throws when nothing has rendered yet or a 2D
 * context is unavailable. The returned canvas is TAINTED (and its
 * `toDataURL`/`toBlob` throw `SecurityError`) if a cross-origin basemap tile
 * was drawn without CORS -- callers should surface that as an error.
 */
export function compositeMapCanvas(container: HTMLElement): HTMLCanvasElement {
  const canvases = collectMapCanvases(container);
  const first = canvases[0];
  if (!first) {
    throw new Error("No rendered map canvas found to export.");
  }
  const out = document.createElement("canvas");
  out.width = first.width;
  out.height = first.height;
  const ctx = out.getContext("2d");
  if (!ctx) {
    throw new Error("Could not acquire a 2D context for map export.");
  }
  for (const canvas of canvases) {
    const opacity = canvas.parentElement?.style.opacity;
    ctx.globalAlpha = opacity ? Number(opacity) : 1;
    const match = /^matrix\(([^)]+)\)$/.exec(canvas.style.transform);
    const parts = match
      ? match[1]!.split(",").map((value) => Number(value.trim()))
      : undefined;
    if (parts && parts.length === 6 && parts.every((n) => Number.isFinite(n))) {
      ctx.setTransform(
        parts[0]!,
        parts[1]!,
        parts[2]!,
        parts[3]!,
        parts[4]!,
        parts[5]!,
      );
    } else {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    ctx.drawImage(canvas, 0, 0);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  return out;
}

/** Composite the map and return a PNG data URL (throws on a tainted canvas). */
export function mapContainerToPngDataUrl(container: HTMLElement): string {
  return compositeMapCanvas(container).toDataURL("image/png");
}

// ---------------------------------------------------------------------------
// GeoJSON — serialize the host-fed vector data (no OL dependency).
// ---------------------------------------------------------------------------

interface GeoJsonFeature {
  readonly type: "Feature";
  readonly geometry: unknown;
  readonly properties: Record<string, unknown>;
}

/** Normalize a LayerSpec's inline `geojson` (FeatureCollection | Feature |
 *  bare Geometry) into a flat array of GeoJSON Features. */
function featuresOfGeoJson(geojson: unknown): GeoJsonFeature[] {
  if (typeof geojson !== "object" || geojson === null) {
    return [];
  }
  const record = geojson as Record<string, unknown>;
  if (record["type"] === "FeatureCollection") {
    const features = record["features"];
    if (!Array.isArray(features)) {
      return [];
    }
    return features.flatMap((feature) => featuresOfGeoJson(feature));
  }
  if (record["type"] === "Feature") {
    const properties = record["properties"];
    return [
      {
        type: "Feature",
        geometry: record["geometry"],
        properties:
          typeof properties === "object" && properties !== null
            ? (properties as Record<string, unknown>)
            : {},
      },
    ];
  }
  // A bare Geometry (the LayerSpec contract permits it) -> wrap as a Feature.
  if (typeof record["type"] === "string") {
    return [{ type: "Feature", geometry: record, properties: {} }];
  }
  return [];
}

/** Serialize a choropleth boundary {@link FeatureCollection} to pretty GeoJSON
 *  text. (It is already GeoJSON-shaped; this is the map-side analogue of the
 *  table CSV/GeoJSON exports.) */
export function featureCollectionToGeoJson(
  features: FeatureCollection,
): string {
  return JSON.stringify(features, null, 2);
}

/**
 * Combine overlay {@link LayerSpec}s' inline GeoJSON into ONE
 * FeatureCollection, tagging each feature with its source layer's id/label/kind
 * (under `theodoliteLayer*` keys) so a downstream consumer can tell the layers
 * apart after the merge.
 */
export function layersToGeoJson(layers: readonly LayerSpec[]): string {
  const features: GeoJsonFeature[] = [];
  for (const layer of layers) {
    for (const feature of featuresOfGeoJson(layer.geojson)) {
      features.push({
        ...feature,
        properties: {
          ...feature.properties,
          theodoliteLayerId: layer.id,
          theodoliteLayerLabel: layer.label,
          theodoliteLayerKind: layer.kind,
        },
      });
    }
  }
  return JSON.stringify({ type: "FeatureCollection", features }, null, 2);
}

/** Build one GeoJSON FeatureCollection text from whatever map data is present:
 *  the choropleth boundary features and/or the overlay layers. Returns
 *  `undefined` when neither is supplied (nothing to export). */
export function mapGeoJson(input: {
  readonly features?: FeatureCollection | undefined;
  readonly layers?: readonly LayerSpec[] | undefined;
}): string | undefined {
  const merged: GeoJsonFeature[] = [];
  if (input.features) {
    for (const feature of input.features.features) {
      merged.push({
        type: "Feature",
        geometry: feature.geometry,
        properties: {
          ...feature.properties,
          theodoliteLayerKind: "choropleth",
        },
      });
    }
  }
  if (input.layers) {
    for (const layer of input.layers) {
      for (const feature of featuresOfGeoJson(layer.geojson)) {
        merged.push({
          ...feature,
          properties: {
            ...feature.properties,
            theodoliteLayerId: layer.id,
            theodoliteLayerLabel: layer.label,
            theodoliteLayerKind: layer.kind,
          },
        });
      }
    }
  }
  if (merged.length === 0 && !input.features && !input.layers) {
    return undefined;
  }
  return JSON.stringify(
    { type: "FeatureCollection", features: merged },
    null,
    2,
  );
}

// ---------------------------------------------------------------------------
// Share-link — encode/decode a curated MapViewSpec in a URL param.
// ---------------------------------------------------------------------------

/** Default URL query param carrying the encoded map view. */
export const MAP_VIEW_SHARE_PARAM = "mapView";

function toBase64Url(json: string): string {
  const bytes = new TextEncoder().encode(json);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function fromBase64Url(token: string): string {
  const padded = token.replace(/-/g, "+").replace(/_/g, "/");
  const base64 = padded + "=".repeat((4 - (padded.length % 4)) % 4);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

/** Encode a {@link MapViewSpec} into a URL-safe (base64url, unpadded) token. */
export function encodeMapView(view: MapViewSpec): string {
  return toBase64Url(JSON.stringify(view));
}

/**
 * Decode a share token back into a validated {@link MapViewSpec}, or
 * `undefined` for a malformed token / JSON / a payload that fails validation.
 * Validation runs through the SAME `mapViewSpecFromUnknown` gate the untrusted
 * dashboard-spec path uses -- a share link is untrusted input.
 */
export function decodeMapViewToken(token: string): MapViewSpec | undefined {
  let json: string;
  try {
    json = fromBase64Url(token);
  } catch {
    return undefined;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return undefined;
  }
  return mapViewSpecFromUnknown(parsed);
}

function toUrl(input: string): URL {
  try {
    return new URL(input);
  } catch {
    const base =
      typeof globalThis !== "undefined" &&
      (globalThis as { location?: { href?: string } }).location?.href
        ? (globalThis as { location: { href: string } }).location.href
        : "http://localhost/";
    return new URL(input, base);
  }
}

/** Build a shareable link to `baseUrl` carrying the encoded map view in its
 *  `param` query parameter (default {@link MAP_VIEW_SHARE_PARAM}). */
export function buildMapShareLink(
  baseUrl: string,
  view: MapViewSpec,
  param: string = MAP_VIEW_SHARE_PARAM,
): string {
  const url = toUrl(baseUrl);
  url.searchParams.set(param, encodeMapView(view));
  return url.toString();
}

/** Read + validate a {@link MapViewSpec} from a URL's share param, or
 *  `undefined` when absent/invalid. The decode counterpart of
 *  {@link buildMapShareLink}. */
export function readMapViewFromUrl(
  url: string,
  param: string = MAP_VIEW_SHARE_PARAM,
): MapViewSpec | undefined {
  const token = toUrl(url).searchParams.get(param);
  return token ? decodeMapViewToken(token) : undefined;
}

// ---------------------------------------------------------------------------
// Download helpers — anchor-click a Blob/text (mirrors downloadPng.ts).
// ---------------------------------------------------------------------------

/** Trigger a browser download of `blob` under `filename` via an anchor click. */
export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Download a text payload (default JSON) under `filename`. */
export function downloadText(
  text: string,
  filename: string,
  mimeType = "application/json",
): void {
  triggerDownload(new Blob([text], { type: mimeType }), filename);
}

/** Composite the map container to PNG and download it. Propagates the
 *  tainted-canvas `SecurityError` so callers can surface it. */
export function downloadMapPng(
  container: HTMLElement,
  filename = "map.png",
): void {
  const dataUrl = mapContainerToPngDataUrl(container);
  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = filename;
  link.click();
}

/**
 * Composite the map container to a PNG, wrap it in a single-page PDF sized to the
 * image (portrait/landscape by aspect), and download it (#4206 v3 export option B,
 * Dheeraj-approved jsPDF dep). Propagates the tainted-canvas `SecurityError` so
 * callers can surface it. The PDF page is the PNG at 1 px → 1 pt, so the map fills
 * the page with no scaling artefacts.
 */
export function downloadMapPdf(
  container: HTMLElement,
  filename = "map.pdf",
): void {
  const canvas = compositeMapCanvas(container);
  const width = canvas.width;
  const height = canvas.height;
  const dataUrl = canvas.toDataURL("image/png");
  const doc = new jsPDF({
    orientation: width >= height ? "landscape" : "portrait",
    unit: "pt",
    format: [width, height],
  });
  doc.addImage(dataUrl, "PNG", 0, 0, width, height);
  doc.save(filename);
}
