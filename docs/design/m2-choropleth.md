# Design note: M2 choropleth

Depends on: docs/design/m1-query-table.md
Contract: docs/contract/data-source-contract-v0.md section 3
Kickoff: M2 choropleth (OpenLayers, equal-area from capabilities, join on geoid)

## Context

M1 posts a QuerySpec and paints a ranked table. Geometry is still missing. Values and shapes stay separate: the client joins them on `geoid`.

Out of scope: deck.gl, cross-filter (M3), dashboard save (M4).

### Blast radius

- `@theodolite/geo`: LOW (empty stub today)
- Mock `/features`: LOW (new read path)
- Playground / QueryWorkbench: MEDIUM (adds a map next to the table)

## Goal

The playground shows the same query as a choropleth: county polygons colored by the first selected measure, using the capabilities equal-area CRS, with a legend.

## Acceptance

- Mock serves GeoJSON at `GET /features/{level}/{vintage}` with `geoid` on each feature.
- Client joins `/query` rows to those features on `geoid`. Counties without a row stay unfilled.
- OpenLayers view uses `capabilities.projections.equalArea` (EPSG:5070 in the mock).
- Shared sequential ramp (d3-scale) plus a min/max legend.
- Unit tests cover join and missing-geoid behavior.
- `pnpm typecheck`, `pnpm test`, `pnpm lint`, `pnpm format:check` pass.

## Options

| | A — GeoJSON /features | B — Real MVT pyramid | C — Inline fixture polygons in the app |
|---|---|---|---|
| What | OGC features endpoint from the contract | Generate MVT for z/x/y | Polygons baked into the React bundle |
| Gain | Contract-faithful join; five counties need no pyramid | Matches production tile path | Fastest |
| Cost | Not a tile server | Too much for five fixtures | Bypasses the data contract |
| Risk | Viewers confuse this with production tiles | Empty tiles still fail the join proof | Host cannot swap geometry |

**Decision: A.** Five mock counties are a feature collection, not a tile pyramid. `/tiles` stays a stub. Production hosts implement MVT. The join on `geoid` is the M2 proof.

## Design

1. Mock polygons are small lon/lat boxes around each county seat. They are not Census shapes.
2. `valuesByGeoid(response, measureKey)` reads numeric cells keyed by `geoid`.
3. OpenLayers VectorLayer styles each feature from that map. Missing keys: stroke only.
4. Ramp: `scaleSequential(interpolateBlues).domain([min, max])`.
5. Query limit still applies. A limit of 2 colors two counties; the rest stay empty. That is ranked-query behavior, not a bug.

## Edge cases

- Empty query result: map draws outlines, legend says no values.
- Limit smaller than feature count: partial fill.
- Feature geoid with no row: unfilled.

## Documentation

- README status: M2 in progress on this branch.
- This file is `Design-Note-Source` for M2 commits.
