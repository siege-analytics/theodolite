# Design note: Dashboard filters

## Context

M4-M9 already ship named datasets, map chrome, geoid overlay, and a 12-column board. Grain (level / vintage / geometry) is still a workbench control, not a `DashboardSpec` field. Dataset `where` is per-dataset. Databricks-style dashboard parameters do not exist.

`QueryWorkbench.tsx` is 627 lines and owns fetch, query builder, layout, and every panel. That is the freeze class of bug waiting to happen.

## Goal

1. `DashboardSpec.filters[]` is the dashboard parameter list.
2. Applying a filter ANDs into each dataset query (or rewrites `geography.vintage`).
3. A field missing from a dataset is skipped with a visible note.
4. Copied JSON includes `filters`.
5. Split the workbench so the filter bar, board, and query editor are separate modules.

## Decision

**Chosen:** spec-level `DashboardFilter { id, field, operator, value }` applied in `@theodolite/query` before `client.query`. Vintage is both grain and a filter with field `geography.vintage`. Place uses `geoid`. A contributions floor (`contributions.amount` `>=`) demonstrates skip on the ACS dataset.

**Rejected:** rewriting only the mock backend (the spec would still lie). **Rejected:** duplicating `where` into every stored dataset (the dataset query stays the author's query; dashboard filters are a separate layer).

## Acceptance

- Changing vintage or county refetches every bound dataset.
- ACS query does not receive `contributions.amount` when that filter is set; the board shows a skip note.
- `pnpm test` covers `applyDashboardFilters`.
- Revert `applyDashboardFilters`; `applyDashboardFilters` tests go red.

## Assumptions

- Filters AND together. No OR across dashboard filters.
- Empty values are no-ops.
- Workbench split is in scope so the filter work can be reviewed without a 700-line component.
