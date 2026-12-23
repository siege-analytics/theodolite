<!-- SPDX-License-Identifier: Apache-2.0 -->
# Design note: M4 dashboard spec (draught)

Depends on: docs/design/m3-charts.md

## Context

The playground already runs one query across map, bar, and table. The product is a **saved dashboard spec**, not a one-off workbench. This draught serializes that layout as `DashboardSpec`.

Out of scope: layout editor, load-from-URL, rose chart, cross-filter beyond selected geoid.

## Goal

The current QuerySpec becomes a three-panel `DashboardSpec` the user can copy. Vite's mock proxy returns JSON (not HTML) when `:8787` is down, so Safari does not report a JSON SyntaxError.

## Acceptance

- `dashboardFromQuery` builds map, chart, and table panels from one QuerySpec.
- The playground shows that JSON.
- Mock-down proxy responses are `application/json`.
- `pnpm typecheck`, `pnpm test`, `pnpm lint` pass.

## Decision

Reuse the existing `DashboardSpec` / `PanelSpec` types. No layout editor yet: panels are fixed (map | bar, then table).
