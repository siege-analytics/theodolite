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
  | "timeline"
  | "layers"
  | "sparkline"
  | "pie"
  | "histogram"
  | "dotPlot"
  | "facetGrid"
  | "statusPanel"
  | "waveTrend"
  | "heatmap";

/** The geometry a vector-overlay layer draws as. */
export type LayerKind = "point" | "line" | "polygon";

/**
 * Presentational style for one vector-overlay layer. Every field is optional;
 * the renderer fills neutral per-{@link LayerKind} defaults (see
 * `resolveLayerStyle` in `@theodolite/geo`). Colours are any CSS colour string
 * (hex / `rgb()` / `rgba()`).
 */
export interface LayerStyle {
  /** Fill colour (polygons, and the point marker's disc). */
  readonly fill?: string;
  /** Stroke/outline colour (lines, polygon outlines, point marker rings). */
  readonly stroke?: string;
  /** Stroke width in px. */
  readonly strokeWidth?: number;
  /** Draw the stroke dashed (e.g. a trade-area/catchment outline). */
  readonly dashed?: boolean;
  /** Marker radius in px for `kind: "point"`. */
  readonly pointRadius?: number;
}

/**
 * One styled vector layer in a {@link MultiLayerMapSpec}. Its `geojson` is
 * supplied INLINE by the host (e.g. the storeminder portal's `store_geo`
 * payload) and is deliberately DECOUPLED from {@link QuerySpec}: store geometry
 * (a pin, a catchment polygon, a building footprint) is not an aggregated
 * geoid->value metric, so it does not flow through the `/theodolite/v0`
 * query/registry contract. The spec layer treats `geojson` as opaque; the
 * renderer reads it with OpenLayers' GeoJSON format (a GeoJSON
 * `FeatureCollection`, `Feature`, or bare geometry object).
 */
export interface LayerSpec {
  readonly id: string;
  /** Human label shown in the layer toggle + categorical legend. */
  readonly label: string;
  readonly kind: LayerKind;
  /** Inline GeoJSON (FeatureCollection | Feature | Geometry), host-fed. */
  readonly geojson: unknown;
  readonly style?: LayerStyle;
  /** Initial visibility; defaults to `true`. */
  readonly visible?: boolean;
  /** Override the legend swatch colour; else derived from `style`. */
  readonly legendSwatch?: string;
  /**
   * Honest legend note shown when the layer has no renderable features (e.g.
   * "no trade area derived yet"), instead of silently omitting the layer.
   */
  readonly emptyNote?: string;
  /** Per-layer map attribution (e.g. ODbL for an OSM building footprint). */
  readonly attribution?: string;
}

/**
 * A multi-layer vector overlay (the `"layers"` panel kind): N host-fed styled
 * GeoJSON layers drawn over a basemap, with a per-layer toggle and a
 * CATEGORICAL legend (one swatch per layer, plus honest empty notes). Distinct
 * from the choropleth `"map"` panel, which colours a single geoid-joined
 * dataset by value.
 */
/**
 * One selectable base layer in the overlay's basemap switcher: a human `label`
 * (FirstPartyBasemap objects carry no name of their own) + the `basemap` it
 * selects. See {@link MultiLayerMapSpec.basemapOptions}.
 */
export interface BasemapOption {
  readonly label: string;
  readonly basemap: BasemapId;
}

/**
 * One selectable catchment (trade-area) model in the overlay's catchment
 * switcher (#59-C): a human `label` (e.g. "Point radius", "Fronting arterial",
 * "Drive-time") + the `layerId` of the overlay {@link LayerSpec} that draws it.
 * The options are MUTUALLY EXCLUSIVE — picking one shows its layer and hides the
 * others', so the map never stacks two trade-area models at once. See
 * {@link MultiLayerMapSpec.catchmentOptions}.
 */
export interface CatchmentOption {
  readonly label: string;
  readonly layerId: string;
}

export interface MultiLayerMapSpec {
  readonly layers: readonly LayerSpec[];
  readonly basemap?: BasemapId;
  /**
   * A user-selectable RANGE of base layers (the store-page layer-control
   * panel's base-layer toggle, #59-C). When present (>= 2 entries) the overlay
   * renders a basemap switcher; the first option is the initial base. Each
   * option's `basemap` is a same-origin {@link BasemapId} like every other
   * basemap here — the first-party `/map` rule still holds; a commercial/
   * external option is only ever added once policy allows it (none here).
   * Absent → the single `basemap` renders with no switcher (today's behaviour).
   */
  readonly basemapOptions?: readonly BasemapOption[];
  /**
   * A user-selectable set of MUTUALLY-EXCLUSIVE catchment (trade-area) models
   * (#59-C), each referencing an overlay layer by id. When present the overlay
   * renders a catchment switcher; exactly one option's layer is visible at a
   * time (the first initially), the others hidden — so two trade-area models
   * never stack. Works for 1..N (a single catchment shows one honest option).
   * Options referencing an absent layer id are dropped.
   */
  readonly catchmentOptions?: readonly CatchmentOption[];
  /** Projection code; defaults to the renderer's equal-area default. */
  readonly projectionCode?: string;
}

/**
 * A same-origin ("first-party") basemap the embedding host serves itself,
 * instead of one of the built-in external OSM tilesets. This exists for a host
 * whose policy forbids calling any external tile server/CDN (privacy /
 * self-hosted posture): it supplies its own tile endpoint.
 *
 * Two host-served shapes, both SAME-ORIGIN:
 *  - `raster-xyz`: a brand-styled raster XYZ tileset at a root-relative `url`
 *    template, e.g. `"/basemap/{z}/{x}/{y}.png"`.
 *  - `vector-style`: a root-relative `styleUrl` pointing at a MapLibre/Mapbox
 *    GL style document (`style.json`) the host serves; the renderer draws it as
 *    a vector tile layer. The style's OWN internal tile/glyph URLs are the
 *    host's concern (it authors the style.json); this type only guarantees the
 *    STYLE ENTRY URL is same-origin.
 *
 * The same-origin `url`/`styleUrl` guard is the load-bearing invariant: an
 * absolute or protocol-relative value (`https://...`, `//...`) is rejected by
 * `basemapFromUnknown` and the renderer, so this option cannot become a
 * back-door to the very external hosts it exists to avoid.
 */
export type FirstPartyBasemap =
  | {
      readonly kind: "raster-xyz";
      /** Same-origin XYZ tile template, e.g. `"/basemap/{z}/{x}/{y}.png"`. */
      readonly url: string;
      readonly attribution?: string;
    }
  | {
      readonly kind: "vector-style";
      /** Same-origin MapLibre style document, e.g. `"/static/basemap/style.json"`. */
      readonly styleUrl: string;
      readonly attribution?: string;
    };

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
  /**
   * Optional SECOND measure for a bivariate choropleth (#38 Tier-3). When set
   * (alongside `measureKey`), the map colours each geography by the (measureKey,
   * measure2) class pair on a 3×3 bivariate matrix instead of the single-measure
   * ramp. Absent → ordinary single-measure choropleth.
   */
  readonly measure2?: string | undefined;
  /**
   * Optional map CENTER as `[longitude, latitude]` in EPSG:4326 (lon first,
   * matching GeoJSON axis order). Carried so a shareable map view (#82) can
   * restore WHERE the map is centred, alongside `zoom`. Absent → the renderer
   * keeps its default fit-to-extent behaviour (unchanged). A host that captures
   * the live pan position supplies it; a curated spec may hard-code it.
   */
  readonly center?: readonly [number, number];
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
  /**
   * The vector-overlay layers for a `kind: "layers"` panel. A plain optional
   * field gated by `kind` at the renderer level -- the same convention
   * `mapView`/`scatter` already follow -- not a discriminated union.
   */
  readonly layers?: MultiLayerMapSpec;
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

/**
 * One author-curated choice in an {@link AgentMapSelectorSpec}: a visitor-
 * facing label plus the choropleth {@link AgentMapSpec} stage it shows when
 * selected. The `map` references a dataset the page already curates in
 * `AgentPageSpec.datasets` (the validator enforces that referential integrity
 * exactly like `AgentPageSpec.map`), so an option can only ever point at a
 * dataset/measure the page author already declared -- it is NOT a free-form
 * query builder and opens no new query/column surface. This is the bounded,
 * read-only middle ground between the chrome-free `AgentPage` (no choice) and
 * the full `QueryWorkbench` analyst editor (arbitrary queries): a visitor picks
 * WHICH curated measure/dataset the map shows, nothing more.
 */
export interface AgentMapViewOptionSpec {
  readonly id: string;
  readonly label: string;
  readonly map: AgentMapSpec;
}

/**
 * An OPTIONAL, author-curated measure/dataset selector for the choropleth map
 * stage of an {@link AgentPageSpec} (`AgentPageSpec.mapSelector`). It turns the
 * otherwise fixed `AgentPage` map into a visitor-facing interactive surface:
 * the host author lists a small menu of {@link AgentMapViewOptionSpec} choices
 * and the rendered page shows a `<select>` so a visitor can switch WHICH
 * curated choropleth (measure/dataset) is displayed. Every datasets the options
 * reference are already fetched up front by `AgentPage`, so switching is an
 * instant client-side re-render against already-gated data -- it dispatches no
 * new query and cannot widen the response/column set beyond what the page
 * already requested.
 *
 * `defaultOptionId` selects the initially-shown option; when absent (or not
 * resolving to a real option) the first option is used. When `mapSelector` is
 * present its active option REPLACES `AgentPageSpec.map` as the rendered
 * choropleth stage. `mapSelector` AUGMENTS a static `map` rather than
 * supplanting it: a dataset-bearing page still carries a static `map` (the
 * validator requires one, and it is the non-interactive fallback a host that
 * ignores the selector still renders), and the selector layers visitor choice
 * on top.
 */
export interface AgentMapSelectorSpec {
  readonly options: readonly AgentMapViewOptionSpec[];
  readonly label?: string;
  readonly defaultOptionId?: string;
}

export interface AgentPageSpec {
  readonly id: string;
  readonly title: string;
  readonly entity: AgentEntityRef;
  readonly geography: QueryGeography;
  readonly geometryKind?: GeometryKind;
  readonly datasets: readonly DatasetSpec[];
  /**
   * The choropleth map stage. OPTIONAL: a page may omit it (and `facets`) and
   * carry only a vector-overlay {@link layers} stage -- an "overlay-only"
   * curated map (store geometry over a basemap) with no geoid->value
   * choropleth. When `map` IS present the choropleth path is unchanged: it
   * requires `datasets` and a resolvable `map.datasetId`.
   */
  readonly map?: AgentMapSpec;
  /**
   * OPTIONAL author-curated measure/dataset selector for the choropleth stage
   * (see {@link AgentMapSelectorSpec}). When present, the rendered page exposes
   * a visitor-facing `<select>` and the active option's `map` REPLACES the
   * static `map` above as the rendered choropleth stage. The static `map`
   * remains required on a dataset-bearing page and is the non-interactive
   * fallback (a host that ignores the selector renders it); `mapSelector`
   * layers visitor choice on top. Absent `mapSelector` leaves the page
   * behaving exactly as before.
   */
  readonly mapSelector?: AgentMapSelectorSpec;
  /**
   * Facet panels (top-N / timeline). OPTIONAL and may be absent/empty on an
   * overlay-only page (which has no datasets to facet).
   */
  readonly facets?: readonly AgentFacetSpec[];
  /**
   * A vector-overlay stage: N host-fed, individually-styled GeoJSON layers
   * (store pin, trade-area/catchment polygon, competitor points, building
   * footprint) drawn over a basemap -- the same `"layers"` panel a
   * `DashboardSpec` carries, see {@link MultiLayerMapSpec}.
   *
   * It may be drawn ALONGSIDE the choropleth `map`, OR it may be the page's
   * SOLE stage (an overlay-only page with no `map`/`facets`/`datasets`) -- the
   * composition the storeminder Portal "market analytical map" needs while its
   * demographics choropleth is still a fast-follow. Either way it stays a
   * curated, read-only surface, NOT the `QueryWorkbench` analyst editor.
   *
   * Its layer geometry is host-fed inline (see {@link LayerSpec}) and is
   * deliberately DECOUPLED from the datasets/query contract: store geometry is
   * not an aggregated geoid->value metric, so it never flows through
   * `/query`. A malformed `layers` block is dropped; if it was the page's only
   * stage the page is rejected, otherwise the choropleth still renders.
   */
  readonly layers?: MultiLayerMapSpec;
}

/** One selectable variable (measure) in an {@link AnalyticalViewSpec}: a
 * host-curated label plus the response-column `key` the renderer colours/plots
 * by. The view's `dataset.query` must SELECT every variable's column so the
 * switch is a client-side re-render against already-fetched data. */
export interface AnalyticalVariableSpec {
  readonly key: string;
  readonly label: string;
}

/**
 * Config for a single, curated, INTERACTIVE analytical view (m-viz-switch /
 * sm#4206 v3): ONE subject dataset shown through a user-chosen VIZ TYPE
 * (`vizKinds` — e.g. a thematic map ↔ bar ↔ table ↔ rose ↔ histogram ↔
 * scatter) for a user-chosen VARIABLE (`variables`). Distinct from the
 * `AgentPageSpec` (a fixed map + facets) and the free-form `DashboardSpec`
 * grid: it is ONE primary view with a viz-type switcher + variable picker (the
 * "chart selector"/"variable selector" asks), rendered read-only through the
 * existing per-kind renderers (`PanelTile`) — NOT the `QueryWorkbench` analyst
 * editor, and NOT a multi-panel grid. `breaks`/colour controls layer on top as
 * a follow-on (they style the chosen viz, not this composition).
 *
 * The data path mirrors `AgentPage`: the client resolves registry/capabilities/
 * features, runs `dataset.query` ONCE, and the switch/variable change is a pure
 * client-side re-render against that response (every variable is a column the
 * query already selected). A map viz additionally needs `/features` geometry
 * for the view's `geography`.
 */
export interface AnalyticalViewSpec {
  readonly id: string;
  readonly title: string;
  readonly geography: QueryGeography;
  readonly geometryKind?: GeometryKind;
  /** The single dataset whose query feeds every viz type. Its `query.select`
   *  must include every {@link variables} column. */
  readonly dataset: DatasetSpec;
  /** The viz types the switcher offers (a subset of {@link PanelKind}); the
   *  first is the initial view unless {@link defaultKind} is set. */
  readonly vizKinds: readonly PanelKind[];
  /** The variables the picker offers; the first is initial unless
   *  {@link defaultVariable} names one. */
  readonly variables: readonly AnalyticalVariableSpec[];
  readonly defaultKind?: PanelKind;
  readonly defaultVariable?: string;
  /** Basemap for the `"map"` viz. */
  readonly basemap?: BasemapId;
  /** Optional host-fed vector overlays drawn with the `"map"` viz (store pin,
   *  trade-area, competitors) — same inline-GeoJSON contract as everywhere. */
  readonly layers?: MultiLayerMapSpec;
}
