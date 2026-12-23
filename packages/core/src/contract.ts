/* SPDX-License-Identifier: Apache-2.0 */
export type FieldType = "money" | "count" | "ratio" | "category" | "geoid";
export type TemporalKind = "cycle" | "vintage" | "none";
export type SuppressionClass = "public" | "bucketed" | "restricted";

export interface FieldDef {
  readonly id: string;
  readonly label: string;
  readonly type: FieldType;
  readonly unit?: string;
  readonly aggregations: readonly string[];
  readonly levels: readonly string[];
  readonly vintages: readonly string[];
  readonly temporal: TemporalKind;
  readonly suppressionClass: SuppressionClass;
  readonly provenance: string;
  readonly description?: string;
}

export interface DimensionDef {
  readonly id: string;
  readonly label: string;
  readonly values: readonly string[];
}

export interface Registry {
  readonly vocabularyVersion: string;
  readonly fields: readonly FieldDef[];
  readonly dimensions: readonly DimensionDef[];
}

export type GeometryKind = "seat-box" | "point" | "boundary";

export interface Capabilities {
  readonly entitlement: "public" | "authenticated" | "staff";
  readonly suppression: {
    readonly kThreshold: number;
    readonly buckets: string;
  };
  readonly restrictedSurfacesExist: boolean;
  readonly projections: {
    readonly equalArea: string;
    readonly webMercator: string;
    readonly default: string;
  };
  readonly levels: readonly string[];
  readonly vintages: readonly string[];
  readonly geometryKinds?: readonly GeometryKind[];
  readonly export: {
    readonly formats: readonly string[];
    readonly restrictedFieldsExportable: boolean;
  };
}

export interface QueryColumn {
  readonly key: string;
  readonly type: FieldType | "string";
  readonly level?: string;
  readonly suppressed?: boolean;
}

export type QueryCell = string | number | boolean | null;

export interface QueryResponse {
  readonly columns: readonly QueryColumn[];
  readonly rows: ReadonlyArray<Readonly<Record<string, QueryCell>>>;
  readonly total: number;
  readonly suppression?: {
    readonly applied: boolean;
    readonly rule: string;
    readonly affectedRows: number;
  };
}

/**
 * Wire response from the temporal-window contract endpoint
 * (a backend `GET .../events/temporal-window/`). Deliberately NOT
 * `QueryResponse`-shaped -- this
 * endpoint resolves an analyst-curated event + its linked agents and returns
 * event/window/agent metadata alongside financial figures, not a
 * columns/rows/total query result. Mirrors the backend's temporal-window
 * payload field-for-field.
 */
export interface TemporalEventRef {
  readonly event_uuid: string;
  readonly event_type: string;
  readonly event_date: string;
  readonly narrative_event_type: string;
  readonly duration_mode: string;
  readonly window_pre_days: number | null;
  readonly window_post_days: number | null;
}

export interface TemporalWindow {
  readonly start: string;
  readonly end: string | null;
  readonly pre_days: number | null;
  readonly post_days: number | null;
  readonly duration_mode: string | null;
}

/**
 * `kind`/`fec_id` are present only when `resolved` is true -- an event-mode
 * participant with no matching FEC-sourced Agent (or a raw-mode agent
 * reference, which is always `resolved: true` with both fields present) is
 * the only two shapes this union needs to cover.
 */
export interface TemporalAgentRef {
  readonly agent_uuid: string | null;
  readonly role_in_event: string | null;
  readonly resolved: boolean;
  readonly kind?: "candidate" | "committee";
  readonly fec_id?: string;
}

/**
 * `by_agent` is keyed ONLY by resolved agents' `fec_id` -- an unresolved
 * agent (see `TemporalAgentRef.resolved`) has no key in either `by_agent`
 * map at all, not a null-valued entry. Consumers must check for key
 * presence, not just a null value.
 */
export interface TemporalWindowedFinancial {
  readonly available: boolean;
  readonly reason?: string;
  readonly grain: "day" | null;
  readonly by_agent?: Readonly<
    Record<
      string,
      {
        readonly window_amount: number;
        readonly baseline_amount: number;
        readonly delta: number;
        readonly baseline_span_days: number;
      }
    >
  >;
}

export interface TemporalCycleContext {
  readonly by_agent: Readonly<
    Record<
      string,
      {
        readonly receipts_total: number | null;
        readonly spend_to_candidates: number | null;
      }
    >
  >;
  readonly note: string;
}

export interface TemporalWindowResponse {
  readonly event: TemporalEventRef | null;
  readonly window: TemporalWindow;
  readonly agents: readonly TemporalAgentRef[];
  readonly financial: {
    readonly windowed: TemporalWindowedFinancial;
    readonly cycle_context: TemporalCycleContext;
  };
  readonly contract_version: string;
  readonly money_caveat?: string;
}

/**
 * Request shape for `DataSourceClientLike.temporalWindow()`. Mirrors the
 * endpoint's own two mutually-exclusive query-param modes exactly
 * (`?event=<uuid>` vs. `?date=&window_pre_days=&window_post_days=&agent=`,
 * `fec/contract.py`'s `TemporalWindowView.get()`) -- no invented third mode.
 */
export type TemporalWindowRef =
  | { readonly event: string; readonly cycle?: number }
  | {
      readonly date: string;
      readonly windowPreDays?: number;
      readonly windowPostDays?: number;
      readonly agents: ReadonlyArray<{
        readonly kind: "candidate" | "committee";
        readonly fecId: string;
      }>;
      readonly cycle?: number;
    };

export interface DataSourcePaths {
  readonly registry: string;
  readonly query: string;
  readonly capabilities: string;
  readonly tiles: string;
  readonly features: string;
  readonly temporalWindow: string;
}

// registry/query/capabilities are exact-match endpoints (nothing appended after
// them) so they carry a trailing slash to match Django's APPEND_SLASH-enforced
// URLs directly -- verified live against a contract backend: POST {baseUrl}/query (no
// slash) 301-redirects to {baseUrl}/query/, and per the WHATWG fetch spec a
// 301 on a POST is followed as a bodyless GET, which the backend's query/
// route (POST-only)
// then rejects with 405. GET-only registry/capabilities happened to survive the
// same redirect (method is preserved for GET), but relied on an incidental
// extra round-trip rather than a correct URL. tiles/features are path prefixes
// with further segments appended after them (see tileUrl()/features() below),
// so they stay slash-less.
export const defaultPaths: DataSourcePaths = {
  registry: "/registry/",
  query: "/query/",
  capabilities: "/capabilities/",
  tiles: "/tiles",
  features: "/features",
  // Exact-match GET (query params only, no appended segments), same
  // trailing-slash discipline as registry/query/capabilities above.
  temporalWindow: "/temporal-window/",
};

export interface PolygonGeometry {
  readonly type: "Polygon";
  readonly coordinates: ReadonlyArray<ReadonlyArray<readonly [number, number]>>;
}

export interface MultiPolygonGeometry {
  readonly type: "MultiPolygon";
  readonly coordinates: ReadonlyArray<
    ReadonlyArray<ReadonlyArray<readonly [number, number]>>
  >;
}

export interface PointGeometry {
  readonly type: "Point";
  readonly coordinates: readonly [number, number];
}

export type FeatureGeometry =
  PolygonGeometry | MultiPolygonGeometry | PointGeometry;

export interface GeoFeature {
  readonly type: "Feature";
  readonly id: string;
  readonly properties: Readonly<Record<string, string>>;
  readonly geometry: FeatureGeometry;
}

export interface FeatureCollection {
  readonly type: "FeatureCollection";
  readonly features: readonly GeoFeature[];
}
