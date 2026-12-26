# Design note: M3 charts (draught)

Depends on: docs/design/m2-choropleth.md

## Context

The playground has a ranked table and a choropleth. A draught also needs a chart of the same QuerySpec, with one shared selection so map, chart, and table stay in lockstep.

Out of scope: rose/polar, full dashboard save, server-side cross-filter.

## Goal

A bar chart of the first measure, plus click-to-select a county that highlights on chart, table, and map.

## Acceptance

- Bar categories are county names; values are the first measure.
- Clicking a bar, table row, or map feature sets the same selected geoid.
- Default query limit is 5 so the mock counties all appear.
- `pnpm typecheck`, `pnpm test`, `pnpm lint` pass.

## Decision

ECharts bar in `@theodolite/charts` (option builder) and `@theodolite/react` (host). Selection lives in QueryWorkbench state, not a global store.
