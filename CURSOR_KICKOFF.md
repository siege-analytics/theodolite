<!-- SPDX-License-Identifier: Apache-2.0 -->
# Cursor Kickoff — Theodolite

You are scaffolding **Theodolite**, a reusable, embeddable geo-analytical dashboard & query-builder. Read `README.md`, `docs/design/theodolite-design-brief.md`, and `docs/contract/data-source-contract-v0.md` first — they are authoritative. This file is the build sequence and your first task.

## Ground rules
- **TypeScript + React.** pnpm workspace monorepo (see brief §7 for the package layout).
- **Spec-driven:** query / panel / dashboard are serializable JSON. Rendering = pure function of spec + data. No hidden state.
- **OpenLayers is the main map engine; deck.gl is 3D-only; ECharts is the primary chart engine.** Do not introduce MapLibre/Mapbox/Google; do not make deck.gl the base map.
- **Theodolite enforces no governance.** Read the capabilities descriptor and adapt the UI; never invent suppression/entitlement logic client-side.
- Build against the **mock backend** — never hardcode a real data source.

## Milestones (each is a PR)

- **M0 — Scaffold.** pnpm monorepo; `packages/{core,geo,charts,query,react,embed}`, `apps/playground`, `mock-backend/`. TS strict, Vite (library mode), lint/format, CI. Define the three spec types in `packages/core` and a typed contract client (`/registry`, `/query`, `/tiles`, `/capabilities`). Mock backend serves the contract with fixtures (a handful of counties + 2 vintages + 2 fields).
- **M1 — Query builder → table.** `react-querybuilder` reads the registry → query spec → `/query` → a TanStack Table panel. Proves registry + semantic query end-to-end.
- **M2 — Choropleth.** OpenLayers map, equal-area projection from capabilities; MVT geometry from `/tiles` joined client-side by `geoid` to `/query` values; shared d3-scale color ramp + legend.
- **M3 — Charts + cross-filter.** ECharts panels (bar, line, and a rose/polar); a shared cross-filter context so selecting on one panel filters the others.
- **M4 — Dashboard compose + save.** Multi-panel layout; serialize/deserialize the dashboard spec; deep-link + saved-analysis round-trip; export (CSV/XLSX/PNG).
- **M5 — Embed API.** `mount(el, opts)` + `<theodolite-dashboard>` Web Component; a second host page in the playground proving embedding.
- **M6 — 3D + OGC export.** deck.gl 3D layers (extruded choropleth, 3D hexbin) synced over OL; "Open in GIS" via OGC API Features / GeoJSON.
- **M7 — Capability adaptivity.** Honor suppression classes (hide/bucket/soft-render), gate restricted-field export, adapt to entitlement levels from `/capabilities`.

## Your first task (M0)
Scaffold the monorepo and the mock backend, define the three spec TypeScript types and the contract client, and land a green CI. Deliver a running `apps/playground` that fetches `/registry` and `/capabilities` from the mock backend and prints them — no UI yet. Open a PR titled `M0: scaffold + contract types + mock backend`.

## What to ask the product owner before starting
- Confirm **Apache-2.0** license (currently provisional).
- Confirm the shared **vocabulary** source for `field.id` names + geographic levels (an ontology handle) so saved analyses are portable.
