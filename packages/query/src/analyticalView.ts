/* SPDX-License-Identifier: Apache-2.0 */
import type {
  AnalyticalVariableSpec,
  AnalyticalViewSpec,
  PanelKind,
} from "@theodolite/core";
import { basemapFromUnknown } from "@theodolite/core";
import { geographyFromUnknown, geometryKindFromUnknown } from "./agentPage";
import { multiLayerMapSpecFromUnknown } from "./layerSpec";
import { isPanelKind, querySpecFromUnknown } from "./spec";

/**
 * Validate an untrusted `AnalyticalViewSpec` (the sm#4206 v3 single interactive
 * view: ONE dataset shown through a chosen viz type for a chosen variable).
 * Returns `undefined` on any shape violation so the embed falls through to its
 * other spec shapes — `AnalyticalViewSpec` is distinguished from
 * `AgentPageSpec`/`DashboardSpec` by requiring BOTH `vizKinds` AND `variables`
 * (and carrying no `entity`/`panels`), so a well-formed payload matches only one.
 *
 * Guards mirror the other untrusted-path validators: the `dataset.query` is
 * re-validated through `querySpecFromUnknown` (never trusted verbatim),
 * `vizKinds` is filtered to recognised `PanelKind`s, `variables` to
 * `{key,label}` pairs, and `defaultKind`/`defaultVariable` are dropped unless
 * they name a member of the validated lists. A view with no usable viz kind or
 * no variable is rejected (there is nothing to render/switch).
 */
export function analyticalViewFromUnknown(
  value: unknown,
): AnalyticalViewSpec | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  if (typeof record["id"] !== "string" || typeof record["title"] !== "string") {
    return undefined;
  }
  const geography = geographyFromUnknown(record["geography"]);
  if (!geography) {
    return undefined;
  }
  // The single subject dataset. Its query is re-validated, never trusted.
  const datasetValue = record["dataset"];
  if (typeof datasetValue !== "object" || datasetValue === null) {
    return undefined;
  }
  const datasetRecord = datasetValue as Record<string, unknown>;
  const query = querySpecFromUnknown(datasetRecord["query"]);
  if (
    typeof datasetRecord["id"] !== "string" ||
    typeof datasetRecord["title"] !== "string" ||
    !query
  ) {
    return undefined;
  }
  const dataset = {
    id: datasetRecord["id"],
    title: datasetRecord["title"],
    query,
  };

  // Viz kinds: keep only recognised PanelKinds; dedupe preserving order.
  const vizKinds: PanelKind[] = [];
  if (Array.isArray(record["vizKinds"])) {
    for (const k of record["vizKinds"]) {
      if (typeof k === "string" && isPanelKind(k) && !vizKinds.includes(k)) {
        vizKinds.push(k);
      }
    }
  }
  // Variables: {key,label} string pairs; dedupe by key preserving order.
  const variables: AnalyticalVariableSpec[] = [];
  const seenKeys = new Set<string>();
  if (Array.isArray(record["variables"])) {
    for (const v of record["variables"]) {
      if (typeof v !== "object" || v === null) {
        continue;
      }
      const vr = v as Record<string, unknown>;
      if (
        typeof vr["key"] === "string" &&
        typeof vr["label"] === "string" &&
        !seenKeys.has(vr["key"])
      ) {
        seenKeys.add(vr["key"]);
        variables.push({ key: vr["key"], label: vr["label"] });
      }
    }
  }
  // Nothing to render or nothing to colour/plot → not an analytical view.
  if (vizKinds.length === 0 || variables.length === 0) {
    return undefined;
  }

  const defaultKind =
    typeof record["defaultKind"] === "string" &&
    isPanelKind(record["defaultKind"]) &&
    vizKinds.includes(record["defaultKind"])
      ? record["defaultKind"]
      : undefined;
  const defaultVariable =
    typeof record["defaultVariable"] === "string" &&
    seenKeys.has(record["defaultVariable"])
      ? record["defaultVariable"]
      : undefined;
  const basemap = basemapFromUnknown(record["basemap"]);
  const layers = multiLayerMapSpecFromUnknown(record["layers"]);
  const geometryKind = geometryKindFromUnknown(record["geometryKind"]);

  return {
    id: record["id"],
    title: record["title"],
    geography,
    dataset,
    vizKinds,
    variables,
    ...(defaultKind ? { defaultKind } : {}),
    ...(defaultVariable ? { defaultVariable } : {}),
    ...(basemap !== undefined ? { basemap } : {}),
    ...(layers ? { layers } : {}),
    ...(geometryKind ? { geometryKind } : {}),
  };
}
