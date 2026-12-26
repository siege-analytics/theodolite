# Design note: M1 query builder to ranked table

Contract: docs/contract/data-source-contract-v0.md
Brief: docs/design/theodolite-design-brief.md section 7

This note is written after the M1 code landed on `feature/m1_query_table`, so the merge gate has a durable design source. It records the decision that was implemented, not a new fork of the product.

## Context

M0 shipped a typed contract client, a mock `/registry` `/capabilities` `/query`, and a playground that printed catalog JSON. The next kickoff milestone is: registry fields feed a query builder, a serializable `QuerySpec` is posted to `/query`, and a table shows ranked rows plus an untruncated total.

What must keep working: M0 contract types, ranked `limit` plus `total`, CI typecheck/test/lint/format.

Out of scope: maps (M2), charts (M3), dashboard save (M4), embed (M5).

### Blast radius

- `QuerySpec` / `QueryGroup`: MEDIUM (call sites: mock `runQuery`, playground via `@theodolite/query`, tests)
- Mock `runQuery`: MEDIUM (HTTP handler plus unit tests)
- Playground host: LOW (single app)

## Goal

A person can pick geography, vintage, and limit, optionally add builder rules, and see a ranked county table with `Showing n of total` against the mock.

## Acceptance

- Registry fields and dimensions appear in the builder.
- Posted body is a `QuerySpec` (`select`, `geography`, `grain`, `where`, `order`, `limit`).
- Table rows come from `POST /query`. Ranked copy uses `rows.length` and `total`.
- Unknown `where` fields (for example `party` on the mock) do not empty the result.
- Empty filter values do not wipe the table.
- `pnpm typecheck`, `pnpm test`, `pnpm lint`, `pnpm format:check` pass.

## Assumptions

- Mock data stays five Texas counties.
- Default spec selects every registry measure, `grain: ["geoid"]`, first measure descending, `limit` 10 in the mapper (playground default may be smaller for demo).
- Apache-2.0 and vocabulary handle remain product-owner questions.

## Options

| | A — Kickoff stack | B — JSON editor | C — Custom filter form |
|---|---|---|---|
| What | `react-querybuilder` plus TanStack Table | Hand-edit QuerySpec JSON | Ad-hoc inputs per field |
| How | `@theodolite/query` maps registry to spec; `@theodolite/react` hosts builder and table | Playground textarea posts JSON | One-off React controls |
| Gain | Matches the named product path | Fast | Small bundle |
| Cost | Two UI libraries | Does not prove the builder | Forks the spec path |
| Risk | Builder operator mismatch | Spec drift from UI | Duplicate mapping bugs |

**Decision: A.** The milestone exists to prove the builder-to-spec-to-table path. B and C skip that proof.

## Design

```
registry + capabilities
        |
        v
  QueryWorkbench (level, vintage, limit, builder)
        |
        v
  specFromParts -> QuerySpec
        |
        v
  POST /query  ->  runQuery (filter, sort, slice)
        |
        v
  ResultTable (Showing n of total)
```

- **Mapper:** `specFromParts` always selects registry fields, grains on `geoid`, orders the first alias desc.
- **Where:** included only when the group has rules. Mock `matchRule` no-ops unknown fields and empty values, then applies `=` / `in` / numeric compares on known cells. `total` is the filtered length, then `limit` slices rows.
- **UI:** one workbench, no map. Cancel in-flight fetches with a cancelled flag.

### Edge cases

- Empty builder: omit `where`.
- Empty string value: treat as no-op.
- Unknown field: treat as no-op (fixture has no party column).
- `>` / `<` on a non-number cell: current mock returns match-all (accepted debt; measures in the fixture are numbers).

## Documentation plan

- README status line: M1 in progress / landed.
- This note is the M1 design source for commit trailers.
- Update the tracking issue when the PR merges.

## Mission alignment

Theodolite is a spec-driven embeddable query builder. M1 is the first proof that a saved-style `QuerySpec` round-trips through HTTP into a panel. Maps and charts later reuse the same spec.
