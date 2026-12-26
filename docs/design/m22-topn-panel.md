# Design note: M22 top-N aperture panel

Depends on: docs/design/m3-charts.md (cross-filter selection), docs/design/m10-dashboard-filters.md.

## Context

A host's entity-page workstream describes an "Agent page" (candidate,
committee, vendor, or person) as a Theodolite dashboard: a map stage plus
relationship-facet **top-N panels** (geographies, donors, recipients,
vendors, offices) that are scrollable/browsable **in the aperture**,
cross-filtered with the map, with "top 10 of N" counts and a "See all ->"
drill-through that does **not** navigate away from the page.

Theodolite M3 (charts + cross-filter) is done: bar/line/rose/scatter/sankey
panel kinds exist, `selectedGeoid` is threaded through `DashboardCanvas` ->
`PanelTile` -> every result renderer, and `DashboardFilterBar` rewrites every
bound dataset. `QuerySpec` already carries `grain` + `order` + `limit`, and
`QueryResponse.total` carries the untruncated count -- the ranked/top-N
contract shape a ranked facet needs already exists (`docs/design/m1-query-table.md`).

What is missing is a panel *kind* shaped for a compact ranked facet list
(rank + name + value, not a full data-grid) with an in-place "See all"
expansion, plus a home for a curated read-only "Agent page" composition. The
full curated Agent-page composition and the backend-side per-entity wiring
are out of scope for this slice -- see "Out of scope" below.
This note covers the reusable panel primitive only, buildable and testable
against the mock backend today.

## Goal

A `"topN"` panel kind renders the first `limit` rows of a dataset's ranked
`QueryResponse` as a compact list (rank, name, value), shows
`Showing top N of total`, and offers a `See all ->` toggle that expands the
same panel in place into the existing `ResultTable` -- no route change, no
new page. Rows are clickable into the shared cross-filter selection, same as
every other panel kind.

## Out of scope

- The curated, read-only "Agent page" composition (map stage + N aperture
  panels laid out together, distinct from the free-form `QueryWorkbench`
  grid). Tracked as a follow-up slice.
- Backend-side wiring of real donor/recipient/vendor/office dimensions to a
  specific Agent's geoid (host territory; an entity/field mapping is what
  this will eventually bind to).
- Sankey-style money-flow framing of the same facets (the sankey panel kind
  already covers the flow-diagram case; top-N is the ranked-list case).
- **Actually re-querying for the remaining rows when a host wires
  `onSeeAll`.** `response` is already truncated to the dataset's
  `QuerySpec.limit`; a panel has no `DataSourceClient` of its own, so it
  cannot fetch the rest of a ranked list by itself. `ResultTopNPanel` exposes
  an `onSeeAll?` callback as the extension point, but no host calls it yet
  -- without it, the drill-through only re-renders the SAME already-limited
  rows as a table (labeled `Table view ->`, not `See all ->`, so it does not
  promise data it cannot show). Wiring a real requery is follow-up work,
  once a host holds both a panel and the client that produced its dataset.

## Decision

New `PanelKind = "topN"`. A pure `topNRows(response)` helper in
`@theodolite/query` (same layer as `csvFromResponse`) labels rank in
response order -- it does not re-sort, because the dataset's `QuerySpec`
already carries the `order` that produced the ranking; re-sorting client-side
would silently diverge from what the backend (and its suppression/entitlement
gating) actually returned. A `ResultTopNPanel` component in `@theodolite/react`
renders the list and owns the expand/collapse state; expanding renders the
already-existing `ResultTable` against the same `response`, so CSV/GeoJSON
export and column labels keep working in the expanded view for free.

Layout: `topN` panels get the same compact height as `table`/`rose`/
`scatter` (`h: 6`) from `nextLayout`, the function the "Add top N" button
actually calls. (`defaultLayoutForIndex` does not branch on panel kind at
all -- it positions by panel *index* only, for every kind -- so it needed no
change here; an earlier draft of this note incorrectly implied otherwise.)

## Acceptance

- `PanelKind` includes `"topN"`; `isPanelKind` and the playground's "Add top N"
  button round-trip it through `dashboardFromUnknown`/`dashboardSnapshot`.
- `topNRows` labels rows 1..N in response order and never re-sorts.
- `ResultTopNPanel` shows `Showing top N of total`. When `total > rows.length`
  and the host passes `onSeeAll`, a `See all ->` button calls it. When
  `total > rows.length` and no `onSeeAll` is passed, a `Table view ->` button
  expands the SAME truncated response into `ResultTable` in place; a
  `Back to top N` control returns to the compact view. Neither button
  renders when nothing is hidden (`total <= rows.length`).
- Row click calls `onSelect` with the row's geoid, matching `ResultTable`'s
  toggle-off-on-reselect behavior.
- `pnpm typecheck`, `pnpm test`, `pnpm lint`, `pnpm format:check` pass.

## Known limitation

The compact list and the `Table view` expansion can display the same value
differently: the list rounds and comma-formats (`Math.round(value)
.toLocaleString()`); `ResultTable` renders the raw cell. Harmless (no data
loss, both are reading the same `response`) but worth fixing in the same
pass as the real `onSeeAll` requery wiring, since that work will already be
touching this formatting boundary.

## Falsification

Revert `PanelKind`'s `"topN"` member; `isPanelKind` rejects a `topN` panel on
load, `PanelTile` never dispatches to `ResultTopNPanel`, and the playground
has no "Add top N" affordance. `pnpm test` would no longer cover `topNRows`
ranking-without-resort or the round-trip of a `topN` panel kind through
`dashboardFromUnknown`.
