<!-- SPDX-License-Identifier: Apache-2.0 -->

# Overview

Theodolite is a TypeScript and React front end for geo-analytical
exploration. A user picks fields from the backend's registry in a visual
query builder, composes panels over the results, arranges them on a
12-column grid and applies dashboard-level filters. The dashboard is a plain
JSON document (a `DashboardSpec`), so it can be copied, loaded, kept in the
URL and exported.

## What it is

- A **query builder** (`react-querybuilder`) that produces a semantic
  `QuerySpec`: selects, a `where` group, geography (level, vintage, extent),
  grain, order and limit. It is never raw SQL.
- **Composable panels** over named datasets: choropleth map, bar, line,
  rose, scatter, table and top-N list. Sankey and timeline panel kinds
  exist, but a dashboard sankey panel renders empty and a dashboard
  timeline panel renders no chart. Timelines work as Agent page facets
  (see [Usage](usage.md#a-dashboard-spec)).
- **Dashboard filters**, a 12-column layout, and **CSV and GeoJSON export**.
  Fields that the backend's capabilities mark as not exportable are left
  out of both exports.
- A curated, read-only **Agent page** (`AgentPageSpec`): one subject entity,
  a map stage and named top-N or timeline facets, for visitor-facing pages.
- **Embeddable** through `mount()` or the `<theodolite-dashboard>` custom
  element, both from `@theodolite/embed`.

## What it isn't

- Not a GIS clone. Desktop GIS is an export target (GeoJSON), not the product.
- Not a place where data governance lives. Suppression and entitlement are
  enforced by the backend; Theodolite only reads the capabilities descriptor
  and hides, soft-renders or omits restricted fields accordingly.
- Not a federation or query engine. Joins happen server-side.

## Packages

The repository is a pnpm workspace. Each package exports its public API
from `src/index.ts`; see the [API reference](reference.md).

| Package | Role |
|---|---|
| `@theodolite/core` | Spec and contract types, and `DataSourceClient`, the reference contract client that validates every response before trusting it |
| `@theodolite/query` | Spec builders and validators (`dashboardFromUnknown`, `querySpecFromUnknown`, `agentPageFromUnknown`), restricted-field omission, dashboard filters, layout helpers, CSV and GeoJSON export, top-N rows |
| `@theodolite/geo` | Basemap URLs, GEOID joins between query rows and features, legend stops, equal-area projection setup |
| `@theodolite/charts` | ECharts option builders for bar, line, rose, scatter, sankey and timeline charts |
| `@theodolite/react` | React components: `QueryWorkbench`, `AgentPage`, `ChoroplethMap`, the result chart, table and top-N panels |
| `@theodolite/embed` | `mount()`, `resolveClient()`, `setDataSourceClientFactory()` and the `<theodolite-dashboard>` custom element; built into a single-file ESM bundle |
| `apps/playground` | Vite development harness, including `/embed.html` for the custom element |
| `mock-backend` | Reference server implementing the data-source contract with fixture data |

## Rendering stack

| Concern | Library in use |
|---|---|
| 2D maps and choropleths | OpenLayers, with proj4 for equal-area projections |
| Statistical charts | ECharts |
| Scales and colour ramps | `d3-scale`, `d3-scale-chromatic` |
| Tables | TanStack Table |
| Query builder | `react-querybuilder` |

The [design brief](https://github.com/siege-analytics/theodolite/blob/develop/docs/design/theodolite-design-brief.md)
also reserves deck.gl for 3D overlays and Vega-Lite or Observable Plot as a
grammar-of-graphics alternative. Those are design intentions and are not
dependencies of the current packages.

## Status

Theodolite is pre-1.0. The packages are versioned `0.0.0` and are not
published to npm. The data-source contract is **v0 (draft)**. The embed
bundle is published as a GitHub Release asset on each push to `main`
(see [Installation](installation.md)). The `/tiles` route in the mock
backend is a stub.
