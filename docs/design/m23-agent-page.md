# Design note: M23 Agent-page composition

Depends on: docs/design/m22-topn-panel.md (the `topN` panel primitive this
composes), docs/design/m3-charts.md (the `selectedGeoid` cross-filter this
threads), docs/design/m4-dashboard.md (the `DashboardSpec`/`DatasetSpec`
shape this parallels).

Architecture decision (already made, not re-litigated here): the composition
lives as a **generic primitive in `@theodolite/react`**, not authored per-host
in a host. Rationale (consistency with M3 and Slice 1, both host-agnostic; Theodolite's
multi-consumer design intent; avoiding a future double-migration).

## Context

The host's Slice 2 asks for "a curated, read-only 'Agent page'
composition (map stage + N `topN` facet panels laid out together) distinct
from the free-form `QueryWorkbench` analyst editor -- an Agent page is not
exposing query-builder chrome to a site visitor. Needs a `DashboardSpec`
shape for 'N named facets pinned to one entity's geoid' rather than the
general panel-add/remove/reposition grid."

What exists today (verified against `develop` at commit 294568d):

- `QueryWorkbench` (`packages/react/src/QueryWorkbench.tsx`) is the free-form
  analyst editor. It holds all query state, fetches registry/capabilities/
  features/per-dataset responses via a `DataSourceClientLike`, threads
  `selectedGeoid` cross-filter, and renders `DashboardFilterBar` +
  `DatasetQueryEditor` + `DashboardCanvas`. `DashboardCanvas` carries the
  "Add map/chart/line/rose/scatter/sankey/table/top N" buttons; each
  `PanelTile` carries a dataset `<select>`, layout Left/Right/Up/Down shift
  buttons, a Remove button, and (for map/scatter) overlay/measure selects.
  **All of that chrome is exactly what an Agent page must NOT show.**
- The individual result renderers are already chrome-free, presentational,
  and cross-filter-aware: `ChoroplethMap`, `ResultTopNPanel` (Slice 1),
  `ResultTable`, and the chart panels each take a `response` +
  `selectedGeoid` + `onSelect` and nothing editorial. `ResultTopNPanel`
  already implements the "Showing top N of total" + in-place drill-through
  (honest `Table view ->` fallback when no `onSeeAll` host callback is
  wired) the Agent page needs.
- `DashboardSpec`/`DatasetSpec`/`PanelSpec` (`packages/core/src/specs.ts`)
  model the free-form grid: a flat `panels` array whose entries reference
  `datasetId`s, plus optional layout/relations/filters. `dashboardFromUnknown`
  (`packages/query/src/spec.ts`) validates untrusted JSON into a
  `DashboardSpec`, reusing `querySpecFromUnknown` for each dataset's query.

What is missing is (a) a **config shape** that encodes "one subject entity +
a map dataset + N named facet datasets" without the free-form grid's
add/remove/reposition affordances, and (b) a **read-only composition
component** that renders that shape by wiring the existing presentational
renderers together, fetching data via a held client, and threading one
shared `selectedGeoid`. This note covers exactly that, buildable and testable
against the mock backend today.

## Goal

An `AgentPage` component in `@theodolite/react` that takes `{ client, spec }`
and renders a curated, read-only page: a choropleth map stage plus N `topN`
facet panels, all cross-filtered through one `selectedGeoid`, with no
query-builder chrome and no panel add/remove/reposition UI. Its config is a
new `AgentPageSpec` in `@theodolite/core`, validated/normalized from untrusted
JSON by a pure `agentPageFromUnknown` in `@theodolite/query` (the config-driven,
unit-testable core), mirroring how `dashboardFromUnknown` gates `DashboardSpec`.

## Decision

### 1. New spec type `AgentPageSpec` (in `@theodolite/core/src/specs.ts`)

Parallel to `DashboardSpec`, not a variant of it. Reuses `DatasetSpec` and the
`datasetId`-reference pattern so the fetch loop and validation reuse existing
machinery:

```ts
export interface AgentEntityRef {
  readonly geoid: string;
  readonly name?: string;
  readonly kind?: string; // "candidate"|"committee"|"vendor"|"person" —
                          // free string, NOT an enum: the per-entity facet
                          // vocabulary is Slice 4's to own, not
                          // this slice's to hardcode.
}
export interface AgentFacetSpec {
  readonly id: string;
  readonly title: string;
  readonly datasetId: string; // -> AgentPageSpec.datasets[].id
}
export interface AgentMapSpec {
  readonly datasetId: string;
  readonly basemap?: BasemapId;
  readonly measureKey?: string;
}
export interface AgentPageSpec {
  readonly id: string;
  readonly title: string;
  readonly entity: AgentEntityRef;
  readonly geography: QueryGeography;   // level + vintage for features()
  readonly geometryKind?: GeometryKind; // seat-box|point|boundary
  readonly datasets: readonly DatasetSpec[];
  readonly map: AgentMapSpec;
  readonly facets: readonly AgentFacetSpec[];
}
```

`GeometryKind` is imported (types-only) from `./contract`; `contract.ts`
imports nothing from `specs.ts`, so this introduces no cycle.

### 2. Pure `agentPageFromUnknown` (in `@theodolite/query/src/agentPage.ts`)

Mirrors `dashboardFromUnknown`: validates id/title/entity.geoid/geography/
map.datasetId strings, parses `datasets` via the existing `querySpecFromUnknown`
(exported for reuse), parses `facets`, and enforces **referential integrity** --
`map.datasetId` and every `facet.datasetId` must resolve to a real dataset.
Facets referencing a missing dataset are dropped; the whole page returns
`undefined` if it has no datasets, no valid map dataset, or no surviving
facets (same "empty -> undefined" contract `dashboardFromUnknown` uses). This
is the config-driven entry point a host feeds JSON, and it is the unit-tested
core (the repo's convention is to test pure helpers, not `.tsx`; Slice 1's
self-review recorded zero `*.test.tsx` under `packages/react/src`).

`querySpecFromUnknown` is currently module-private in `spec.ts`; it will be
exported so `agentPage.ts` reuses it verbatim rather than duplicating query
validation. Additive change, no behavior change to `dashboardFromUnknown`.

### 3. `AgentPage` component (in `@theodolite/react/src/AgentPage.tsx`)

Self-contained: takes `{ client, spec }`, holds the client, and fetches
registry+capabilities, features (`spec.geography` + `spec.geometryKind`), and
each dataset's `QueryResponse` -- the same three fetch effects `QueryWorkbench`
runs, minus all the editor state. Renders:

- A header naming the subject entity (`spec.entity.name ?? spec.entity.geoid`,
  plus `spec.entity.kind` when present) and `spec.title`.
- A **map stage**: `ChoroplethMap` for `spec.map.datasetId`'s response, with
  `mapView = { basemap: spec.map.basemap ?? "osm", measureKey:
  spec.map.measureKey ?? measureKeys(response)[0] }` (same measure-default
  glue `PanelTile` uses).
- N **facet panels**: one `ResultTopNPanel` per `spec.facets`, keyed by
  `facet.id`, rendering `responses[facet.datasetId]`, with the facet title as
  a heading.

One `useState<string | undefined>` `selectedGeoid` is threaded into the map
and every facet panel with a shared `onSelect` setter -- identical to M3's
cross-filter contract. Clicking a map feature or a facet row highlights that
geoid everywhere. This is read-only *browsing*, not editing.

`columnLabels` (from registry field labels) / `omitCsvKeys` (restricted fields
when `capabilities.export.restrictedFieldsExportable === false`) /
`exportFormats` are derived and passed through to each panel so the
drill-through `ResultTable` keeps correct labels and stays export-gated on a
public page. To avoid duplicating `QueryWorkbench`'s inline derivation, two
tiny pure helpers (`columnLabelsFromRegistry`, `restrictedExportKeys`) are
extracted into `@theodolite/query` and used by BOTH `AgentPage` and
`QueryWorkbench` -- the second caller (AgentPage) is what justifies the
extraction under `writing-code:3`, and it removes, not adds, duplication.

The component emits semantic markup with `agent-page*` CSS classes and does
its own styling in the playground demo's `style.css`; the library component
stays style-light like every other `Result*` renderer.

### 4. Read-only guarantee

`AgentPage` renders `ChoroplethMap` + `ResultTopNPanel` **directly**. It does
NOT render `DashboardCanvas` (the "Add ..." buttons), `PanelTile` (dataset
select / layout shift / Remove / overlay / measure selects),
`DatasetQueryEditor`, or `DashboardFilterBar`. There is no `onAdd`, `onRemove`,
`onPatch`, or layout mutation path in this component at all. That is the
mechanical difference from the free-form grid.

### 5. Playground demo

A view toggle in `apps/playground/src/main.tsx` (default "Workbench" =
existing `QueryWorkbench`, unchanged; new "Agent page" tab renders
`<AgentPage>`) exercises the composition against the mock backend. The demo
`AgentPageSpec` is a static fixture in the playground (`demoAgentPage.ts`):
one map dataset + two facet datasets built from the mock registry's known
field aliases (`contributions_amount`, `acs_median_household_income`), with
facets differing by `order`/`limit` so "Showing top N of total" and the
`Table view ->` drill-through are both visible. The demo's facets are
**synthetic** (same-geography rankings, not real per-entity relationship
edges) -- real per-entity/-facet data binding is Slice 4, called out below.

## Out of scope (explicit boundaries this slice stops at)

- **Slice 3 -- per-panel requery on `See all ->`.** `AgentPage` holds the
  client precisely so a future slice can wire each `ResultTopNPanel`'s
  `onSeeAll` to re-issue the facet's `QuerySpec` with a higher/no `limit`.
  This slice passes **no** `onSeeAll`, so every facet falls back to Slice 1's
  honest in-place `Table view ->` over the already-limited rows. Wiring the
  real requery is Slice 3, not this ticket. The seam (held client, absent
  `onSeeAll`) is created here; the requery is not.
- **Slice 4 -- real backend per-entity facet binding.** The spec carries
  `entity.geoid` and `entity.kind`, but this slice does NOT filter any facet
  query by the entity, does NOT map entity types to a facet vocabulary
  (geographies/donors/recipients/vendors/offices), and does NOT touch the
  donor-dark / money-gate suppression rules. Those are Slice 4 (blocked on
  the open donor-geography-join question). For Slice 2 the
  "pinning to one entity's geoid" is *structural*: facets are grouped under
  one `AgentPageSpec` with one `entity`, and the header names that entity.
  Query-level pinning (each facet `where`-filtered to the entity) is Slice 4.
- **Auto-selecting the entity geoid into `selectedGeoid`.** Deliberately not
  done: the entity's geoid (e.g. a candidate id) is a different kind of id
  from a map feature's geography geoid, so seeding the cross-filter with it
  would select nothing and conflate two concepts. `selectedGeoid` starts
  undefined and is driven purely by cross-filter clicks, exactly as M3.
- **A save/serialize round-trip UI.** `agentPageFromUnknown` gives
  config-driven *loading*; a "copy/load AgentPageSpec" editor like
  `QueryWorkbench`'s spec textarea is not part of a read-only visitor page.

## Acceptance

- `AgentPageSpec`/`AgentFacetSpec`/`AgentMapSpec`/`AgentEntityRef` exist in
  `@theodolite/core` and are exported from its index.
- `agentPageFromUnknown` validates/normalizes JSON: accepts a well-formed
  spec, drops facets pointing at missing datasets, returns `undefined` for a
  spec with no datasets / no valid map dataset / no surviving facets / a
  malformed dataset query. Covered by `agentPage.test.ts`.
- `columnLabelsFromRegistry` / `restrictedExportKeys` are unit-tested and
  used by both `AgentPage` and `QueryWorkbench` (no duplicated inline logic).
- `AgentPage` renders a map stage + one `ResultTopNPanel` per facet, threads
  one `selectedGeoid`, exposes no add/remove/reposition/dataset-select/
  query-builder affordance, and wires no `onSeeAll`.
- `AgentPage` is exported from `@theodolite/react`'s index; the playground's
  "Agent page" tab renders it against the mock backend.
- `pnpm typecheck`, `pnpm test`, `pnpm lint`, `pnpm format:check` all pass;
  test count reported before/after in the PR body.

## Falsification

Revert this slice: `AgentPageSpec` and `agentPageFromUnknown` disappear, so a
host has no config shape for "map + N pinned facets" distinct from the
free-form grid and no validator for it; `AgentPage` disappears, so the only
way to show these facets is the `QueryWorkbench` editor with all its
add/remove/reposition/query-builder chrome exposed to a site visitor -- i.e.
the exact "table stacks or bare QueryWorkbench editors" state this
slice exists to avoid. `pnpm test` would no longer cover
`agentPageFromUnknown`'s referential-integrity validation or the extracted
label/export helpers.

## Addendum: facets are no longer topN-only

This note's original decision above (and `AgentFacetSpec`'s original shape,
`{id, title, datasetId}`) predates the `timeline` `PanelKind`.
`AgentFacetSpec` now carries an optional `kind?: "topN" | "timeline"`
(defaulting to `"topN"` -- every spec with no `kind` field keeps behaving
exactly as this note originally describes) and, for `kind: "timeline"`, a
`temporalRef: TemporalWindowRef` instead of `datasetId` -- that facet's data
comes from `DataSourceClientLike.temporalWindow()`, not the `/query`-sourced
`datasets` this note's "N named facet datasets" framing assumed. `AgentPage`
renders it via `ResultTimelineChart`, not `ResultTopNPanel`. The
timeline facet's own design record is the source of truth for that
decision; it is not reproduced here to avoid two diverging copies of the
same reasoning.
