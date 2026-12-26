<!-- SPDX-License-Identifier: Apache-2.0 -->

# Architecture

Everything in Theodolite is a **serializable spec**. The query builder
produces a query spec, a panel spec says how to draw a dataset, and a
dashboard spec ties datasets, panels, layout and filters together. That
spec-driven core is what makes save, share, URL persistence and export
cheap: they all just move JSON around.

```text
 /registry ─────▶ query builder ──▶ QuerySpec ──┐
                                                 ├──▶ POST /query ──▶ QueryResponse
 /capabilities ─────────────────────────────────┘          │
       │                                                    │   /features (GeoJSON)
       ▼                                                    ▼          │
  hide / soft-render / omit          PanelSpec ──▶ map · chart · table ◀┘ join on GEOID
  restricted fields                        │
                                           ▼
                        DashboardSpec: datasets + panels + layout + filters
                                 save · share · URL hash · CSV / GeoJSON
```

## Layers

**Contract client (`@theodolite/core`).** `DataSourceClient` speaks the
[data-source contract](contract.md): `registry()`, `capabilities()`,
`query()`, `features()`, `tileUrl()` and `temporalWindow()`. It validates
every `/registry`, `/query`, `/capabilities` and temporal-window response
before trusting it, and rejects a malformed one with a named error. A
registry field without a recognised `suppressionClass` is an error, never
treated as public. Hosts can replace the client with any
`DataSourceClientLike` adapter.

**Specs and governance helpers (`@theodolite/query`).** Builders and
validators turn untrusted JSON (URL hash, pasted spec, element attribute)
into typed `DashboardSpec`, `QuerySpec` and `AgentPageSpec` values, or reject
it. Restricted-field helpers strip fields that the registry and capabilities
say the current entitlement can't use from the builder's field list,
`select`, `where`, rendered responses and exports.

**Geography (`@theodolite/geo`).** Query rows carry values keyed by GEOID;
geometry is fetched separately and joined client-side (`joinByGeoid`,
`valuesByGeoid`). Choropleths render in OpenLayers, with `ensureEqualArea`
registering the CONUS Albers equal-area projection (EPSG:5070) through
proj4. `legendStops` computes legend breaks from the value domain, and the
map colours them with a d3 sequential scale.

**Charts (`@theodolite/charts`).** Pure functions build ECharts option
objects for bar, line, rose, scatter, sankey and timeline panels from a
query response.

**Components (`@theodolite/react`).** `QueryWorkbench` is the analyst
editor: datasets, panels on a 12-column grid, dashboard filters, spec
copy and load, and CSV and GeoJSON export. `AgentPage` is a curated,
read-only page for one subject entity: a map stage plus named top-N or
timeline facets. A rejected `/query` or temporal-window response affects
only the panel that asked for it; the other panels keep rendering.

**Embedding (`@theodolite/embed`).** `mount()` renders either component into
an element; the `<theodolite-dashboard>` custom element wraps `mount()` for
hosts without a build step. `tsup` bundles everything, including React, into
one ES module, `theodolite-embed.js`.

## Boundaries

- **Governance is the server's job.** The backend enforces suppression and
  entitlement inside `/registry` and `/query`. Theodolite adapts its UI to
  the capabilities descriptor, and its omissions are a usability layer, not
  the guarantee.
- **Semantic queries, not SQL.** The query API takes a constrained spec,
  which keeps backends portable and governance server-side.
- **Joins are server-side**, apart from the GEOID join between values and
  geometry.
- **Read-only.** Theodolite issues no writes to the backend.

## Further reading

- [ADR 0001: scope, stack and boundaries](adr.md)
- [Design brief](https://github.com/siege-analytics/theodolite/blob/develop/docs/design/theodolite-design-brief.md),
  the original product design, including items not built yet
- [Milestone design notes](https://github.com/siege-analytics/theodolite/tree/develop/docs/design)
