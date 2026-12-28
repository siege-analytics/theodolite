/* SPDX-License-Identifier: Apache-2.0 */
import type {
  Capabilities,
  Combinator,
  DashboardFilter,
  DashboardSpec,
  DatasetRelation,
  DatasetSpec,
  MapViewSpec,
  PanelKind,
  PanelLayout,
  PanelSpec,
  QueryCell,
  QueryGeography,
  QueryGroup,
  QueryOperator,
  QueryResponse,
  QueryRule,
  QuerySelect,
  QuerySpec,
  Registry,
} from "@theodolite/core";
import { basemapFromUnknown } from "@theodolite/core";
import { defaultLayoutForIndex } from "./layout";
import { multiLayerMapSpecFromUnknown } from "./layerSpec";

export interface BuilderField {
  readonly name: string;
  readonly label: string;
}

const OPERATORS: readonly QueryOperator[] = [
  "=",
  "!=",
  "in",
  "notIn",
  ">",
  ">=",
  "<",
  "<=",
  "between",
];

export function aliasForField(fieldId: string): string {
  return fieldId.replaceAll(".", "_");
}

/**
 * The bare field id with any leading "<subject>." namespace prefix removed.
 * Theodolite namespaces every registry field id by subject to avoid
 * cross-subject collisions ("committee.donor_name"), but a host adapter may
 * send the BARE id on the wire, and an untrusted spec can
 * carry the bare form in `select[].field` / a `where` leaf. Only the first dot
 * is the subject boundary (matching such an adapter's prefix stripping), so a
 * field id that itself contains further dots keeps them. A field id with no dot
 * is already bare and returned unchanged.
 */
function bareFieldId(fieldId: string): string {
  const dot = fieldId.indexOf(".");
  return dot === -1 ? fieldId : fieldId.slice(dot + 1);
}

/**
 * The ids of every `suppressionClass === "restricted"` registry field, in BOTH
 * their subject-prefixed canonical form AND their bare (subject-stripped) form.
 * A restriction check against this set therefore recognizes a restricted field
 * whether an untrusted spec names it canonically ("committee.donor_name") or
 * bare ("donor_name") -- the bare form is what the adapter puts on the wire, so
 * a bare reference must not be treated as a different, unrestricted field
 * Fails closed by
 * over-matching: if two subjects share a bare field name and only one is
 * restricted, a bare reference to either is treated as restricted -- the safe
 * direction for a PII gate.
 */
function restrictedFieldIds(registry: Registry): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const field of registry.fields) {
    if (field.suppressionClass === "restricted") {
      ids.add(field.id);
      ids.add(bareFieldId(field.id));
    }
  }
  return ids;
}

/**
 * Whether `fieldRef` (as it appears in an untrusted `select[].field` or `where`
 * leaf) refers to a restricted registry field -- matched against both the
 * prefixed and bare forms of every restricted field, and with the reference's
 * own bare form also checked so a mismatched-prefix reference cannot dodge the
 * gate.
 */
function isRestrictedFieldRef(
  fieldRef: string,
  restricted: ReadonlySet<string>,
): boolean {
  return restricted.has(fieldRef) || restricted.has(bareFieldId(fieldRef));
}

/**
 * Column-header labels keyed by response column key: the fixed geoid/name
 * labels plus each registry field's label under its aliased key. Shared by
 * QueryWorkbench and AgentPage so both label a ResultTable identically
 * (docs/design/m23-agent-page.md).
 */
export function columnLabelsFromRegistry(
  registry: Registry | undefined,
): Record<string, string> {
  const labels: Record<string, string> = { geoid: "GEOID", name: "Name" };
  for (const field of registry?.fields ?? []) {
    labels[aliasForField(field.id)] = field.label;
  }
  return labels;
}

/**
 * Whether restricted fields should be hidden from the given viewer -- the
 * single source of truth for the entitlement -> visibility mapping, read off
 * the capabilities descriptor rather than invented per-component (the design
 * brief: "Read the capabilities descriptor and adapt the UI; never invent
 * suppression/entitlement logic client-side"). Restricted fields are shown
 * only to an explicitly entitled tier ("authenticated"/"staff"); they are
 * hidden for the "public" tier AND whenever capabilities have not resolved
 * (fail closed). Used to gate the builder field list, the fetched select set,
 * and the render boundary consistently.
 */
export function hideRestrictedFor(
  capabilities: Capabilities | undefined,
): boolean {
  return capabilities === undefined || capabilities.entitlement === "public";
}

/**
 * Aliased keys of restricted fields that must be omitted from CSV/GeoJSON
 * export. Fails CLOSED: restricted fields are omitted unless the registry is
 * known AND capabilities have loaded AND they explicitly say restricted fields
 * are exportable. A missing capabilities object (not yet / never loaded -- e.g.
 * a failed or slow /capabilities fetch) or a missing
 * export.restrictedFieldsExportable flag both mean "omit", never "export
 * everything". Callers
 * must ALSO gate rendering on registry+capabilities being resolved so a
 * restricted column never reaches an export affordance before this can
 * enumerate it -- when the registry is unknown this cannot return any keys at
 * all (NIT-1). Keyed on the canonical alias; the free-form AgentPage path,
 * whose selects can carry non-canonical `as` values, uses
 * restrictedResponseKeys instead.
 */
export function restrictedExportKeys(
  registry: Registry | undefined,
  capabilities: Capabilities | undefined,
): string[] {
  if (!registry) {
    return [];
  }
  if (capabilities?.export?.restrictedFieldsExportable === true) {
    return [];
  }
  return registry.fields
    .filter((field) => field.suppressionClass === "restricted")
    .map((field) => aliasForField(field.id));
}

/**
 * Response-column keys (`select[].as`) whose underlying registry field is
 * suppressionClass === "restricted". Unlike deriving aliasForField(field.id)
 * directly, this joins through the query's actual selects, so it stays correct
 * even when a select carries a NON-canonical `as` -- e.g. an untrusted
 * AgentPageSpec dataset whose `{ field: "committee.donor_name", as: "dn" }`
 * would otherwise dodge an alias-keyed omit set. Returns [] when the registry is unknown; callers must additionally
 * gate rendering on registry+capabilities being resolved.
 *
 * The field-identity match normalizes subject prefixing: a restricted registry
 * field ("committee.donor_name") is recognized whether the untrusted select
 * names it canonically OR bare ("donor_name"). Exact string equality alone
 * missed the bare form -- and a host adapter may put the bare form on the
 * wire unchanged, so a bare `select[].field` fetched the real restricted value
 * with zero mitigation.
 */
export function restrictedResponseKeys(
  registry: Registry | undefined,
  select: readonly QuerySelect[],
): string[] {
  if (!registry) {
    return [];
  }
  const restricted = restrictedFieldIds(registry);
  return select
    .filter((s) => isRestrictedFieldRef(s.field, restricted))
    .map((s) => s.as);
}

/**
 * The ids of every `suppressionClass === "bucketed"` registry field, in BOTH
 * their subject-prefixed canonical form AND their bare form -- the identical
 * bare/canonical matching shape `restrictedFieldIds` uses, applied to a different suppression class.
 * A deliberate near-duplicate, not a shared helper with `restrictedFieldIds`:
 * the two classes gate genuinely different things (hide vs. soft-render), and
 * the restricted-field path is hardened and this does not touch it.
 */
function bucketedFieldIds(registry: Registry): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const field of registry.fields) {
    if (field.suppressionClass === "bucketed") {
      ids.add(field.id);
      ids.add(bareFieldId(field.id));
    }
  }
  return ids;
}

/**
 * Whether `fieldRef` refers to a `"bucketed"` registry field -- same
 * bare/prefixed matching as `isRestrictedFieldRef`, independent function.
 */
function isBucketedFieldRef(
  fieldRef: string,
  bucketed: ReadonlySet<string>,
): boolean {
  return bucketed.has(fieldRef) || bucketed.has(bareFieldId(fieldRef));
}

/**
 * Response-column keys (`select[].as`) whose underlying registry field is
 * `suppressionClass === "bucketed"` (the
 * "honor suppression classes (hide/bucket/soft-render)" scope). A bucketed field is not hidden (unlike a
 * restricted one) -- it is still fetched, visible, and exportable; the only
 * change is that its on-screen VALUE is marked as a k-anonymized estimate
 * rather than an exact figure, so a viewer doesn't mistake one for the other.
 * Mirrors `restrictedResponseKeys`'s exact join shape (joins through the
 * query's actual selects so a non-canonical `as` is still caught) -- see that
 * function's docstring for why the join, not a direct `aliasForField`
 * lookup, is required.
 */
export function softRenderResponseKeys(
  registry: Registry | undefined,
  select: readonly QuerySelect[],
): string[] {
  if (!registry) {
    return [];
  }
  const bucketed = bucketedFieldIds(registry);
  return select
    .filter((s) => isBucketedFieldRef(s.field, bucketed))
    .map((s) => s.as);
}

/**
 * A copy of `where` with every leaf predicate on a restricted field removed
 * (recursively, at any nesting depth), keying on the same normalized
 * subject-prefix-insensitive identity as restrictedResponseKeys. Empty groups
 * left behind are harmless (queryGroupHasRules treats them as no rules).
 *
 * A `where` predicate on a restricted field is a suppression-BYPASS oracle: an
 * un-entitled viewer who cannot SELECT a restricted field can still reference
 * it in a filter and binary-search its value from the result count/presence,
 * defeating the SELECT-side gate entirely. specFromParts (QueryWorkbench) and
 * AgentPage both pass untrusted `where` trees straight through to the wire;
 * this strips restricted predicates from them wherever hideRestricted applies
 * This is the client-side half
 * of a defense-in-depth gate -- the server remains the authoritative enforcer
 * of a restricted-field filter it should never honor for a public caller.
 */
export function omitRestrictedWhere(
  where: QueryGroup | undefined,
  registry: Registry | undefined,
): QueryGroup | undefined {
  if (!where || !registry) {
    return where;
  }
  const restricted = restrictedFieldIds(registry);
  const prune = (group: QueryGroup): QueryGroup => ({
    combinator: group.combinator,
    rules: group.rules.flatMap((rule): Array<QueryRule | QueryGroup> => {
      if ("combinator" in rule) {
        return [prune(rule)];
      }
      return isRestrictedFieldRef(rule.field, restricted) ? [] : [rule];
    }),
  });
  return prune(where);
}

/**
 * A copy of `spec` whose `where` tree has had restricted-field predicates
 * stripped (omitRestrictedWhere), dropping the `where` key entirely if nothing
 * meaningful survives. For the AgentPage untrusted-dataset path, which sends
 * each dataset's query straight to the wire without going through specFromParts.
 */
export function withRestrictedWhereOmitted(
  spec: QuerySpec,
  registry: Registry | undefined,
): QuerySpec {
  if (!spec.where || !registry) {
    return spec;
  }
  const where = omitRestrictedWhere(spec.where, registry);
  if (where && queryGroupHasRules(where)) {
    return { ...spec, where };
  }
  const { where: _dropped, ...rest } = spec;
  void _dropped;
  return rest;
}

/**
 * A copy of `select` with every entry referencing a restricted registry field
 * removed, keying on the same bare/canonical-insensitive identity
 * `omitRestrictedWhere` uses. Gates what is FETCHED, not just what is later
 * dropped at the display/export boundary -- a restricted field's actual VALUE
 * must never cross the wire for an un-entitled viewer, the same invariant
 * `QueryWorkbench.selectsFromRegistry(hideRestricted)` already enforces for
 * its own, registry-BUILT select list. This is the counterpart for
 * `AgentPage`'s untrusted, already-constructed dataset queries, where
 * `selectsFromRegistry` does not apply (it builds a select list from the
 * registry from scratch; this filters an existing untrusted one).
 */
export function omitRestrictedSelect(
  select: readonly QuerySelect[],
  registry: Registry | undefined,
): QuerySelect[] {
  if (!registry) {
    return [...select];
  }
  const restricted = restrictedFieldIds(registry);
  return select.filter((s) => !isRestrictedFieldRef(s.field, restricted));
}

/**
 * A copy of `spec` whose `select` has had restricted-field entries stripped
 * (omitRestrictedSelect). Unlike `withRestrictedWhereOmitted`, this never
 * drops `select` itself -- an empty result is a valid, meaningful value (the
 * caller decides whether to skip dispatching a query with nothing left to
 * select; see `AgentPage.tsx`'s call sites).
 */
export function withRestrictedSelectOmitted(
  spec: QuerySpec,
  registry: Registry | undefined,
): QuerySpec {
  if (!registry) {
    return spec;
  }
  return { ...spec, select: omitRestrictedSelect(spec.select, registry) };
}

/**
 * Applies BOTH restricted-field gates -- select (fetch) and where (bypass-
 * oracle) -- in one call. Exists so a call site cannot apply one gate while
 * forgetting the other: that exact split-application shape (where stripped,
 * select not) is the failure this guards against. Both `AgentPage.tsx`
 * call sites that need restricted-field gating use this, not the two
 * narrower functions independently.
 */
export function withRestrictedFieldsOmitted(
  spec: QuerySpec,
  registry: Registry | undefined,
): QuerySpec {
  return withRestrictedWhereOmitted(
    withRestrictedSelectOmitted(spec, registry),
    registry,
  );
}

/**
 * A copy of `response` with the given column keys removed from BOTH `columns`
 * and every row -- used to drop restricted columns at the render boundary so
 * an un-entitled viewer never sees them on screen (DOM/screenshot scraping),
 * not only out of export. `total` and
 * `suppression` are preserved; an empty key list returns the response
 * unchanged.
 */
export function omitResponseColumns(
  response: QueryResponse,
  keys: readonly string[],
): QueryResponse {
  if (keys.length === 0) {
    return response;
  }
  const skip = new Set(keys);
  const columns = response.columns.filter((column) => !skip.has(column.key));
  const rows = response.rows.map((row) => {
    const next: Record<string, QueryCell> = {};
    for (const [key, value] of Object.entries(row)) {
      if (!skip.has(key)) {
        next[key] = value;
      }
    }
    return next;
  });
  return { ...response, columns, rows };
}

export function builderFieldsFromRegistry(
  registry: Registry,
  options?: { readonly hideRestricted?: boolean },
): BuilderField[] {
  const fields = options?.hideRestricted
    ? registry.fields.filter((field) => field.suppressionClass !== "restricted")
    : registry.fields;
  return [
    { name: "geoid", label: "GEOID" },
    { name: "name", label: "Name" },
    ...fields.map((field) => ({
      name: field.id,
      label: field.label,
    })),
    ...registry.dimensions.map((dimension) => ({
      name: dimension.id,
      label: dimension.label,
    })),
  ];
}

export function emptyQueryGroup(): QueryGroup {
  return { combinator: "and", rules: [] };
}

export function queryGroupHasRules(group: QueryGroup | undefined): boolean {
  if (group === undefined) {
    return false;
  }
  return group.rules.some((rule) => {
    if ("combinator" in rule) {
      return queryGroupHasRules(rule);
    }
    return true;
  });
}

export function selectsFromRegistry(
  registry: Registry,
  options?: { readonly hideRestricted?: boolean },
): QuerySelect[] {
  // Gate what is FETCHED, not just what the builder dropdown offers: an
  // un-entitled viewer's default query must not request restricted fields at
  // all, or they arrive in the response and render.
  const fields = options?.hideRestricted
    ? registry.fields.filter((field) => field.suppressionClass !== "restricted")
    : registry.fields;
  return fields.map((field) => ({
    field: field.id,
    agg: field.aggregations[0] ?? "value",
    as: aliasForField(field.id),
  }));
}

export function specFromParts(input: {
  readonly registry: Registry;
  readonly geography: QueryGeography;
  readonly where?: QueryGroup;
  readonly limit?: number;
  readonly hideRestricted?: boolean;
}): QuerySpec {
  const hideRestricted = input.hideRestricted ?? false;
  const select = selectsFromRegistry(input.registry, { hideRestricted });
  // Gate the WHERE tree, not just the select set: a restricted-field predicate
  // is a suppression-bypass oracle even when the field is dropped from select
  // Strip restricted predicates
  // for an un-entitled viewer, matching the select-side gate.
  const where = hideRestricted
    ? omitRestrictedWhere(input.where, input.registry)
    : input.where;
  const first = select[0];
  return {
    select,
    geography: input.geography,
    // Aggregate grain (empty dimension list), not list grain: the backend's
    // /capabilities/ may mark list grain as requiring entitlement public/
    // anonymous callers don't have (grain="list" -> 403 grain_forbidden). Aggregate grain already returns one row per
    // geography -- the shape every default panel (choropleth/bar/table)
    // needs -- so this is the correct default, not a capability downgrade.
    grain: [],
    ...(first
      ? { order: [{ field: first.as, direction: "desc" as const }] }
      : {}),
    ...(input.limit !== undefined ? { limit: input.limit } : {}),
    ...(queryGroupHasRules(where) && where ? { where } : {}),
  };
}

export function dashboardFromQuery(
  spec: QuerySpec,
  title = "Theodolite draught",
  mapView?: MapViewSpec,
): DashboardSpec {
  return dashboardFromDatasets({
    title,
    datasets: [{ id: "primary", title: "Query", query: spec }],
    mapDatasetId: "primary",
    chartDatasetId: "primary",
    tableDatasetId: "primary",
    ...(mapView ? { mapView } : {}),
  });
}

export function dashboardFromDatasets(input: {
  readonly title?: string;
  readonly datasets: readonly DatasetSpec[];
  readonly mapDatasetId: string;
  readonly chartDatasetId: string;
  readonly tableDatasetId: string;
  readonly overlayDatasetId?: string;
  readonly mapView?: MapViewSpec;
  readonly filters?: DashboardSpec["filters"];
}): DashboardSpec {
  const mapView = input.mapView ?? { basemap: "osm" as const };
  const overlayDatasetId =
    input.overlayDatasetId && input.overlayDatasetId !== input.mapDatasetId
      ? input.overlayDatasetId
      : undefined;
  const panels: PanelSpec[] = [
    {
      id: "map",
      title: "Choropleth",
      kind: "map",
      datasetId: input.mapDatasetId,
      ...(overlayDatasetId ? { overlayDatasetId } : {}),
      mapView,
      layout: defaultLayoutForIndex("map", 0),
    },
    {
      id: "chart",
      title: "Bar",
      kind: "chart",
      datasetId: input.chartDatasetId,
      layout: defaultLayoutForIndex("chart", 1),
    },
    {
      id: "table",
      title: "Ranked table",
      kind: "table",
      datasetId: input.tableDatasetId,
      layout: defaultLayoutForIndex("table", 2),
    },
  ];
  const relations: DatasetRelation[] = overlayDatasetId
    ? [
        {
          leftDatasetId: input.mapDatasetId,
          rightDatasetId: overlayDatasetId,
          on: "geoid",
        },
      ]
    : [];
  return {
    id: "playground",
    title: input.title ?? "Theodolite draught",
    datasets: input.datasets,
    panels,
    ...(relations.length > 0 ? { relations } : {}),
    ...(input.filters && input.filters.length > 0
      ? { filters: input.filters }
      : {}),
  };
}

export function dashboardSnapshot(input: {
  readonly title?: string;
  readonly datasets: readonly DatasetSpec[];
  readonly panels: readonly PanelSpec[];
  readonly relations?: readonly DatasetRelation[];
  readonly filters?: DashboardSpec["filters"];
}): DashboardSpec {
  return {
    id: "playground",
    title: input.title ?? "Theodolite draught",
    datasets: input.datasets,
    panels: input.panels,
    ...(input.relations && input.relations.length > 0
      ? { relations: input.relations }
      : {}),
    ...(input.filters && input.filters.length > 0
      ? { filters: input.filters }
      : {}),
  };
}

export function queryForDataset(
  dashboard: DashboardSpec,
  datasetId: string,
): QuerySpec | undefined {
  return dashboard.datasets.find((dataset) => dataset.id === datasetId)?.query;
}

export function isQueryOperator(value: string): value is QueryOperator {
  return (OPERATORS as readonly string[]).includes(value);
}

function isCombinator(value: string): value is Combinator {
  return value === "and" || value === "or";
}

function isQueryRule(value: unknown): value is QueryRule {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record["field"] === "string" &&
    typeof record["operator"] === "string" &&
    isQueryOperator(record["operator"]) &&
    "value" in record
  );
}

export function queryGroupFromUnknown(value: unknown): QueryGroup | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  if (
    typeof record["combinator"] !== "string" ||
    !isCombinator(record["combinator"]) ||
    !Array.isArray(record["rules"])
  ) {
    return undefined;
  }
  const rules: Array<QueryRule | QueryGroup> = [];
  for (const item of record["rules"]) {
    if (isQueryRule(item)) {
      rules.push({
        field: item.field,
        operator: item.operator,
        value: item.value,
      });
      continue;
    }
    const nested = queryGroupFromUnknown(item);
    if (nested) {
      rules.push(nested);
    }
  }
  return { combinator: record["combinator"], rules };
}

export function isPanelKind(value: string): value is PanelKind {
  return (
    value === "table" ||
    value === "map" ||
    value === "chart" ||
    value === "line" ||
    value === "rose" ||
    value === "scatter" ||
    value === "sankey" ||
    value === "topN" ||
    value === "timeline" ||
    value === "layers" ||
    value === "sparkline" ||
    value === "pie" ||
    value === "histogram" ||
    value === "dotPlot" ||
    value === "facetGrid" ||
    value === "statusPanel" ||
    value === "waveTrend" ||
    value === "heatmap"
  );
}

export function querySpecFromUnknown(value: unknown): QuerySpec | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  if (!Array.isArray(record["select"]) || !Array.isArray(record["grain"])) {
    return undefined;
  }
  const geographyValue = record["geography"];
  if (typeof geographyValue !== "object" || geographyValue === null) {
    return undefined;
  }
  const geographyRecord = geographyValue as Record<string, unknown>;
  if (
    typeof geographyRecord["level"] !== "string" ||
    typeof geographyRecord["vintage"] !== "string"
  ) {
    return undefined;
  }
  const select: QuerySelect[] = [];
  for (const item of record["select"]) {
    if (typeof item !== "object" || item === null) {
      continue;
    }
    const row = item as Record<string, unknown>;
    if (
      typeof row["field"] === "string" &&
      typeof row["agg"] === "string" &&
      typeof row["as"] === "string"
    ) {
      select.push({ field: row["field"], agg: row["agg"], as: row["as"] });
    }
  }
  const grain = record["grain"].filter(
    (item): item is string => typeof item === "string",
  );
  // An empty grain array is a legitimate, meaningful value -- it's how this
  // package encodes "aggregate" grain (a host adapter maps a non-empty grain
  // array to grain="list" and an empty array to grain="aggregate";
  // see the specFromParts default and its regression test). Only an absent
  // or malformed select[] makes the spec invalid; an empty grain[] does not.
  if (select.length === 0) {
    return undefined;
  }
  const geography: QueryGeography = {
    level: geographyRecord["level"],
    vintage: geographyRecord["vintage"],
  };
  const where = queryGroupFromUnknown(record["where"]);
  const limit =
    typeof record["limit"] === "number" && Number.isFinite(record["limit"])
      ? record["limit"]
      : undefined;
  return {
    select,
    geography,
    grain,
    ...(where ? { where } : {}),
    ...(limit !== undefined ? { limit } : {}),
  };
}

/**
 * Validate/normalize untrusted JSON into a {@link MapViewSpec}, or `undefined`
 * when it is not an object or lacks a valid `basemap`. Extracted as the SINGLE
 * MapViewSpec validator so both the dashboard-spec panel path (below) and the
 * #82 map-export share-link decode (`@theodolite/react` `decodeMapViewToken`)
 * validate an untrusted map-view through the exact same gate -- a new field
 * added to MapViewSpec must be wired HERE once (the #41 drift guard in
 * spec.test.ts fails until it is), not in two drifting copies.
 *
 * zoom/minZoom/maxZoom are finite numbers (ChoroplethMap `view.setZoom` etc.);
 * `center` is a finite `[lon, lat]` pair (#82) dropped wholesale if partial.
 */
export function mapViewSpecFromUnknown(
  value: unknown,
): MapViewSpec | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const mapRecord = value as Record<string, unknown>;
  const basemap = basemapFromUnknown(mapRecord["basemap"]);
  if (basemap === undefined) {
    return undefined;
  }
  const finiteNumber = (v: unknown): number | undefined =>
    typeof v === "number" && Number.isFinite(v) ? v : undefined;
  const zoom = finiteNumber(mapRecord["zoom"]);
  const minZoom = finiteNumber(mapRecord["minZoom"]);
  const maxZoom = finiteNumber(mapRecord["maxZoom"]);
  const centerValue = mapRecord["center"];
  let center: readonly [number, number] | undefined;
  if (Array.isArray(centerValue) && centerValue.length === 2) {
    const lon = finiteNumber(centerValue[0]);
    const lat = finiteNumber(centerValue[1]);
    if (lon !== undefined && lat !== undefined) {
      center = [lon, lat];
    }
  }
  return {
    basemap,
    ...(zoom !== undefined ? { zoom } : {}),
    ...(minZoom !== undefined ? { minZoom } : {}),
    ...(maxZoom !== undefined ? { maxZoom } : {}),
    ...(typeof mapRecord["measureKey"] === "string"
      ? { measureKey: mapRecord["measureKey"] }
      : {}),
    ...(typeof mapRecord["measure2"] === "string"
      ? { measure2: mapRecord["measure2"] }
      : {}),
    ...(center !== undefined ? { center } : {}),
  };
}

function panelSpecFromUnknown(value: unknown): PanelSpec | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  if (
    typeof record["id"] !== "string" ||
    typeof record["title"] !== "string" ||
    typeof record["kind"] !== "string" ||
    !isPanelKind(record["kind"]) ||
    typeof record["datasetId"] !== "string"
  ) {
    return undefined;
  }
  const layoutValue = record["layout"];
  let layout: PanelLayout | undefined;
  if (typeof layoutValue === "object" && layoutValue !== null) {
    const layoutRecord = layoutValue as Record<string, unknown>;
    if (
      typeof layoutRecord["x"] === "number" &&
      typeof layoutRecord["y"] === "number" &&
      typeof layoutRecord["w"] === "number" &&
      typeof layoutRecord["h"] === "number"
    ) {
      layout = {
        x: layoutRecord["x"],
        y: layoutRecord["y"],
        w: layoutRecord["w"],
        h: layoutRecord["h"],
      };
    }
  }
  const mapView = mapViewSpecFromUnknown(record["mapView"]);
  // The `"layers"` vector-overlay stage for a `kind: "layers"` panel. Validated
  // through the SAME shared untrusted-JSON validator the AgentPage overlay path
  // uses (`multiLayerMapSpecFromUnknown`), so a host-fed dashboard spec cannot
  // smuggle an unvalidated overlay in through the dashboard path. A malformed
  // or absent `layers` block degrades to `undefined` (the field is simply
  // omitted) per the non-fatal contract -- the panel itself still round-trips.
  const layers = multiLayerMapSpecFromUnknown(record["layers"]);
  return {
    id: record["id"],
    title: record["title"],
    kind: record["kind"],
    datasetId: record["datasetId"],
    ...(typeof record["overlayDatasetId"] === "string"
      ? { overlayDatasetId: record["overlayDatasetId"] }
      : {}),
    ...(mapView ? { mapView } : {}),
    ...(layers ? { layers } : {}),
    ...(layout ? { layout } : {}),
    ...(typeof record["scatter"] === "object" &&
    record["scatter"] !== null &&
    typeof (record["scatter"] as Record<string, unknown>)["xKey"] ===
      "string" &&
    typeof (record["scatter"] as Record<string, unknown>)["yKey"] === "string"
      ? {
          scatter: {
            xKey: (record["scatter"] as Record<string, unknown>)[
              "xKey"
            ] as string,
            yKey: (record["scatter"] as Record<string, unknown>)[
              "yKey"
            ] as string,
          },
        }
      : {}),
  };
}

function dashboardFilterFromUnknown(
  value: unknown,
): DashboardFilter | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  if (
    typeof record["id"] !== "string" ||
    typeof record["field"] !== "string" ||
    typeof record["operator"] !== "string" ||
    !isQueryOperator(record["operator"]) ||
    !("value" in record)
  ) {
    return undefined;
  }
  return {
    id: record["id"],
    field: record["field"],
    operator: record["operator"],
    value: record["value"] as QueryRule["value"],
  };
}

export function dashboardFromUnknown(
  value: unknown,
): DashboardSpec | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  if (
    typeof record["id"] !== "string" ||
    typeof record["title"] !== "string" ||
    !Array.isArray(record["datasets"]) ||
    !Array.isArray(record["panels"])
  ) {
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
    datasets.push({
      id: dataset["id"],
      title: dataset["title"],
      query,
    });
  }
  const panels: PanelSpec[] = [];
  for (const item of record["panels"]) {
    const panel = panelSpecFromUnknown(item);
    if (panel) {
      panels.push(panel);
    }
  }
  if (datasets.length === 0 || panels.length === 0) {
    return undefined;
  }
  const filters: DashboardFilter[] = [];
  if (Array.isArray(record["filters"])) {
    for (const item of record["filters"]) {
      const filter = dashboardFilterFromUnknown(item);
      if (filter) {
        filters.push(filter);
      }
    }
  }
  return {
    id: record["id"],
    title: record["title"],
    datasets,
    panels,
    ...(filters.length > 0 ? { filters } : {}),
  };
}
