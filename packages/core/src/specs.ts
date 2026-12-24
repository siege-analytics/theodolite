/* SPDX-License-Identifier: Apache-2.0 */
/** Serializable query / panel / dashboard specs. Not SQL. */

import type { GeometryKind, TemporalWindowRef } from "./contract";

export type Combinator = "and" | "or";

export type QueryOperator =
  "=" | "!=" | "in" | "notIn" | ">" | ">=" | "<" | "<=" | "between";

export interface QueryRule {
  readonly field: string;
  readonly operator: QueryOperator;
  readonly value: string | number | boolean | ReadonlyArray<string | number>;
}

export interface QueryGroup {
  readonly combinator: Combinator;
  readonly rules: ReadonlyArray<QueryRule | QueryGroup>;
}

export interface QuerySelect {
  readonly field: string;
  readonly agg: string;
  readonly as: string;
}

export interface QueryGeography {
  readonly level: string;
  readonly vintage: string;
  readonly extent?: readonly string[];
}

export interface QueryOrder {
  readonly field: string;
  readonly direction: "asc" | "desc";
}

export interface QuerySpec {
  readonly select: readonly QuerySelect[];
  readonly where?: QueryGroup;
  readonly geography: QueryGeography;
  readonly grain: readonly string[];
  readonly order?: readonly QueryOrder[];
  readonly limit?: number;
}

export type PanelKind =
  | "table"
  | "map"
  | "chart"
  | "line"
  | "rose"
  | "scatter"
  | "sankey"
  | "topN"
  | "timeline";

/**
 * A same-origin ("first-party") basemap the embedding host serves itself,
 * instead of one of the built-in external OSM tilesets. This exists for a host
 * whose policy forbids calling any external tile server/CDN (privacy /
 * self-hosted posture): it supplies its own tile endpoint.
 *
 * The `url` MUST be same-origin -- a root-relative template such as
 * `"/basemap/{z}/{x}/{y}.png"`. An absolute or protocol-relative URL
 * (`https://...`, `//...`) is rejected by `basemapFromUnknown` and by the
 * renderer, so this option cannot become a back-door to the very external
 * hosts it exists to avoid. Brand styling is the host's concern: it serves a
 * brand-styled raster tileset at that same-origin endpoint.
 */
export interface FirstPartyBasemap {
  readonly kind: "raster-xyz";
  /** Same-origin XYZ tile template, e.g. `"/basemap/{z}/{x}/{y}.png"`. */
  readonly url: string;
  readonly attribution?: string;
}

/**
 * The built-in external tilesets (`osm`/`osm-hot`), no basemap (`none`), or a
 * host-supplied same-origin {@link FirstPartyBasemap}. The string members are
 * the only ones offered by the workbench UI (`isBasemapId`); the first-party
 * object is config-/capabilities-injected (see `basemapFromUnknown`).
 */
export type BasemapId = "osm" | "osm-hot" | "none" | FirstPartyBasemap;

export interface MapViewSpec {
  readonly basemap: BasemapId;
  readonly zoom?: number;
  readonly minZoom?: number;
  readonly maxZoom?: number;
  readonly measureKey?: string | undefined;
}

export interface PanelLayout {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface DatasetSpec {
  readonly id: string;
  readonly title: string;
  readonly query: QuerySpec;
}

export interface PanelSpec {
  readonly id: string;
  readonly title: string;
  readonly kind: PanelKind;
  readonly datasetId: string;
  readonly overlayDatasetId?: string;
  readonly mapView?: MapViewSpec;
  readonly layout?: PanelLayout;
  readonly scatter?: {
    readonly xKey?: string | undefined;
    readonly yKey?: string | undefined;
  };
}

export interface DatasetRelation {
  readonly leftDatasetId: string;
  readonly rightDatasetId: string;
  readonly on: "geoid";
}

export interface DashboardFilter {
  readonly id: string;
  readonly field: string;
  readonly operator: QueryOperator;
  readonly value: QueryRule["value"];
}

export interface DashboardSpec {
  readonly id: string;
  readonly title: string;
  readonly datasets: readonly DatasetSpec[];
  readonly panels: readonly PanelSpec[];
  readonly relations?: readonly DatasetRelation[];
  readonly filters?: readonly DashboardFilter[];
}

/**
 * Config shape for a curated, read-only "Agent page" (see
 * docs/design/m23-agent-page.md): one subject entity, a map stage,
 * and N named facet panels rendered as `topN` lists. Distinct from the
 * free-form `DashboardSpec` grid -- no per-panel layout, no add/remove/
 * reposition affordance -- so it can back a visitor-facing page rather than
 * the analyst `QueryWorkbench` editor.
 */
export interface AgentEntityRef {
  readonly geoid: string;
  readonly name?: string;
  // "candidate" | "committee" | "vendor" | "person" -- kept a free string,
  // NOT an enum: the per-entity facet vocabulary belongs to the host, not
  // this composition to hardcode.
  readonly kind?: string;
}

/**
 * `kind` defaults to `"topN"` when absent -- every pre-existing facet spec
 * (no `kind` field) keeps rendering identically.
 * `datasetId` is required only for `"topN"` (or absent);
 * `"timeline"` facets carry `temporalRef` instead -- their data does not
 * come from `AgentPageSpec.datasets` at all, the same distinction
 * `DataSourceClientLike.temporalWindow()` draws from `query()`. Flat
 * optional fields, not a discriminated union, matching `PanelSpec`'s own established convention (`scatter`/
 * `mapView` are also plain optional fields gated by `kind` at the validator
 * level, not by the type system).
 */
export interface AgentFacetSpec {
  readonly id: string;
  readonly title: string;
  readonly kind?: "topN" | "timeline";
  // References an id in AgentPageSpec.datasets. Required when kind is
  // "topN" or absent.
  readonly datasetId?: string;
  // Required when kind is "timeline".
  readonly temporalRef?: TemporalWindowRef;
}

export interface AgentMapSpec {
  // References an id in AgentPageSpec.datasets.
  readonly datasetId: string;
  readonly basemap?: BasemapId;
  readonly measureKey?: string;
}

export interface AgentPageSpec {
  readonly id: string;
  readonly title: string;
  readonly entity: AgentEntityRef;
  readonly geography: QueryGeography;
  readonly geometryKind?: GeometryKind;
  readonly datasets: readonly DatasetSpec[];
  readonly map: AgentMapSpec;
  readonly facets: readonly AgentFacetSpec[];
}
