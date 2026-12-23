/* SPDX-License-Identifier: Apache-2.0 */
import type {
  AgentEntityRef,
  AgentFacetSpec,
  AgentMapSpec,
  AgentPageSpec,
  BasemapId,
  DatasetSpec,
  GeometryKind,
  QueryGeography,
  TemporalWindowRef,
} from "@theodolite/core";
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
 * Facets failing either check are dropped; the whole page is rejected
 * (returns undefined) when it has no datasets, no valid map dataset, or no
 * surviving facets.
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
  if (!entity || !geography || !Array.isArray(record["datasets"])) {
    return undefined;
  }

  const datasets: DatasetSpec[] = [];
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
  if (datasets.length === 0) {
    return undefined;
  }
  const datasetIds = new Set(datasets.map((dataset) => dataset.id));

  const map = mapFromUnknown(record["map"], datasetIds);
  if (!map) {
    return undefined;
  }

  const facets: AgentFacetSpec[] = [];
  if (Array.isArray(record["facets"])) {
    for (const item of record["facets"]) {
      const facet = facetFromUnknown(item, datasetIds);
      if (facet) {
        facets.push(facet);
      }
    }
  }
  if (facets.length === 0) {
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
    map,
    facets,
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
  return {
    datasetId: record["datasetId"],
    ...(isBasemap(record["basemap"]) ? { basemap: record["basemap"] } : {}),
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

function isBasemap(value: unknown): value is BasemapId {
  return value === "osm" || value === "osm-hot" || value === "none";
}

function geometryKindFromUnknown(value: unknown): GeometryKind | undefined {
  return value === "seat-box" || value === "point" || value === "boundary"
    ? value
    : undefined;
}
