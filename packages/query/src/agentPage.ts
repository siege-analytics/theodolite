/* SPDX-License-Identifier: Apache-2.0 */
import type {
  AgentEntityRef,
  AgentFacetSpec,
  AgentMapSpec,
  AgentPageSpec,
  DatasetSpec,
  GeometryKind,
  LayerKind,
  LayerSpec,
  LayerStyle,
  MultiLayerMapSpec,
  QueryGeography,
  TemporalWindowRef,
} from "@theodolite/core";
import { basemapFromUnknown } from "@theodolite/core";
import { querySpecFromUnknown } from "./spec";

/**
 * Validate/normalize untrusted JSON into an AgentPageSpec (the config-driven
 * entry point for the read-only Agent-page composition, see
 * docs/design/m23-agent-page.md). Mirrors dashboardFromUnknown: it reuses
 * querySpecFromUnknown for each dataset's query and enforces referential
 * integrity -- the map dataset and every `kind: "topN"`-or-absent facet's
 * dataset must resolve to a real dataset. A `kind: "timeline"` facet instead
 * requires a well-formed `temporalRef` and
 * has no dataset reference at all -- its data comes from
 * `DataSourceClientLike.temporalWindow()`, not `/query`.
 * Facets failing either check are dropped.
 *
 * A page validates as ONE of two mutually-exclusive shapes, decided by whether
 * any dataset parsed:
 *  * a CHOROPLETH page (>=1 dataset) -- the original contract, UNCHANGED: a
 *    resolvable `map` dataset and >=1 surviving facet are required, else
 *    rejected (returns undefined). A `layers` overlay is an optional extra.
 *  * an OVERLAY-ONLY page (0 datasets) -- no choropleth/`map`/`facets`; a valid
 *    `layers` vector-overlay stage is required instead, else rejected.
 * An empty page (no datasets AND no overlay) is rejected in both arms.
 */
export function agentPageFromUnknown(
  value: unknown,
): AgentPageSpec | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  if (typeof record["id"] !== "string" || typeof record["title"] !== "string") {
    return undefined;
  }
  const entity = entityFromUnknown(record["entity"]);
  const geography = geographyFromUnknown(record["geography"]);
  if (!entity || !geography) {
    return undefined;
  }

  // `datasets` is now OPTIONAL: an overlay-only page carries none. An absent or
  // non-array value is treated as empty (not a hard reject), so the
  // choropleth-vs-overlay decision below is made purely on how many datasets
  // actually parsed.
  const datasets: DatasetSpec[] = [];
  if (Array.isArray(record["datasets"])) {
    for (const item of record["datasets"]) {
      if (typeof item !== "object" || item === null) {
        continue;
      }
      const dataset = item as Record<string, unknown>;
      const query = querySpecFromUnknown(dataset["query"]);
      if (
        typeof dataset["id"] !== "string" ||
        typeof dataset["title"] !== "string" ||
        !query
      ) {
        continue;
      }
      datasets.push({ id: dataset["id"], title: dataset["title"], query });
    }
  }
  const datasetIds = new Set(datasets.map((dataset) => dataset.id));

  const map = mapFromUnknown(record["map"], datasetIds);

  const facets: AgentFacetSpec[] = [];
  if (Array.isArray(record["facets"])) {
    for (const item of record["facets"]) {
      const facet = facetFromUnknown(item, datasetIds);
      if (facet) {
        facets.push(facet);
      }
    }
  }

  // Optional vector-overlay stage. NON-fatal when the page ALSO has a
  // choropleth (a malformed `layers` block is just dropped). When it is the
  // page's ONLY stage its validity is load-bearing (see the gate below).
  const layers = multiLayerMapSpecFromUnknown(record["layers"]);

  // Two mutually-exclusive valid shapes, decided by whether any dataset
  // parsed:
  //  * CHOROPLETH page (>=1 dataset): the pre-existing contract, UNCHANGED --
  //    a resolvable `map` and >=1 facet are REQUIRED, else the page is
  //    rejected exactly as before. (A `layers` overlay is an optional extra.)
  //  * OVERLAY-ONLY page (0 datasets): no choropleth; a valid `layers` stage
  //    is REQUIRED, else there is nothing to render and the page is rejected.
  // This rejects an empty page (no datasets AND no overlay) in both arms.
  if (datasets.length > 0) {
    if (!map || facets.length === 0) {
      return undefined;
    }
  } else if (!layers) {
    return undefined;
  }

  const geometryKind = geometryKindFromUnknown(record["geometryKind"]);
  return {
    id: record["id"],
    title: record["title"],
    entity,
    geography,
    ...(geometryKind ? { geometryKind } : {}),
    datasets,
    ...(map ? { map } : {}),
    facets,
    ...(layers ? { layers } : {}),
  };
}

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
 * JSON (here, and any future dashboard-panel wiring) shares this one.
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
  return {
    layers,
    ...(basemap !== undefined ? { basemap } : {}),
    ...(typeof record["projectionCode"] === "string"
      ? { projectionCode: record["projectionCode"] }
      : {}),
  };
}

function entityFromUnknown(value: unknown): AgentEntityRef | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  if (typeof record["geoid"] !== "string") {
    return undefined;
  }
  return {
    geoid: record["geoid"],
    ...(typeof record["name"] === "string" ? { name: record["name"] } : {}),
    ...(typeof record["kind"] === "string" ? { kind: record["kind"] } : {}),
  };
}

function geographyFromUnknown(value: unknown): QueryGeography | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  if (
    typeof record["level"] !== "string" ||
    typeof record["vintage"] !== "string"
  ) {
    return undefined;
  }
  return { level: record["level"], vintage: record["vintage"] };
}

function mapFromUnknown(
  value: unknown,
  datasetIds: ReadonlySet<string>,
): AgentMapSpec | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  if (
    typeof record["datasetId"] !== "string" ||
    !datasetIds.has(record["datasetId"])
  ) {
    return undefined;
  }
  const basemap = basemapFromUnknown(record["basemap"]);
  return {
    datasetId: record["datasetId"],
    ...(basemap !== undefined ? { basemap } : {}),
    ...(typeof record["measureKey"] === "string"
      ? { measureKey: record["measureKey"] }
      : {}),
  };
}

function facetFromUnknown(
  value: unknown,
  datasetIds: ReadonlySet<string>,
): AgentFacetSpec | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  if (typeof record["id"] !== "string" || typeof record["title"] !== "string") {
    return undefined;
  }
  const kind = record["kind"];
  if (kind === "timeline") {
    const temporalRef = temporalWindowRefFromUnknown(record["temporalRef"]);
    if (!temporalRef) {
      return undefined;
    }
    return {
      id: record["id"],
      title: record["title"],
      kind: "timeline",
      temporalRef,
    };
  }
  // kind is "topN" or absent -- the pre-timeline shape, unchanged.
  if (
    typeof record["datasetId"] !== "string" ||
    !datasetIds.has(record["datasetId"])
  ) {
    return undefined;
  }
  return {
    id: record["id"],
    title: record["title"],
    datasetId: record["datasetId"],
  };
}

function isAgentKind(value: unknown): value is "candidate" | "committee" {
  return value === "candidate" || value === "committee";
}

/**
 * Validates `TemporalWindowRef`'s two mutually-exclusive modes
 * (`contract.ts` definition, mirroring the backend's
 * own `?event=` vs. `?date=&agent=` query-param exclusivity). `cycle` is
 * optional in both modes.
 */
function temporalWindowRefFromUnknown(
  value: unknown,
): TemporalWindowRef | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  const cycle =
    typeof record["cycle"] === "number" ? record["cycle"] : undefined;
  if (typeof record["event"] === "string") {
    return {
      event: record["event"],
      ...(cycle !== undefined ? { cycle } : {}),
    };
  }
  if (typeof record["date"] !== "string" || !Array.isArray(record["agents"])) {
    return undefined;
  }
  const agents: Array<{ kind: "candidate" | "committee"; fecId: string }> = [];
  for (const item of record["agents"]) {
    if (typeof item !== "object" || item === null) {
      continue;
    }
    const agentRecord = item as Record<string, unknown>;
    if (
      isAgentKind(agentRecord["kind"]) &&
      typeof agentRecord["fecId"] === "string"
    ) {
      agents.push({ kind: agentRecord["kind"], fecId: agentRecord["fecId"] });
    }
  }
  if (agents.length === 0) {
    return undefined;
  }
  const windowPreDays =
    typeof record["windowPreDays"] === "number"
      ? record["windowPreDays"]
      : undefined;
  const windowPostDays =
    typeof record["windowPostDays"] === "number"
      ? record["windowPostDays"]
      : undefined;
  return {
    date: record["date"],
    agents,
    ...(windowPreDays !== undefined ? { windowPreDays } : {}),
    ...(windowPostDays !== undefined ? { windowPostDays } : {}),
    ...(cycle !== undefined ? { cycle } : {}),
  };
}

function geometryKindFromUnknown(value: unknown): GeometryKind | undefined {
  return value === "seat-box" || value === "point" || value === "boundary"
    ? value
    : undefined;
}
