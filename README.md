<!-- SPDX-License-Identifier: Apache-2.0 -->

<p align="center">
  <a href="https://siege-analytics.github.io/theodolite/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/source/_static/brand/theodolite-lockup-dark.svg">
      <img src="docs/source/_static/brand/theodolite-lockup-light.svg" alt="Theodolite by Siege Analytics" width="520">
    </picture>
  </a>
</p>

<p align="center">
  <a href="https://siege-analytics.github.io/theodolite/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/source/_static/brand/theodolite-social-dark.png">
      <img src="docs/source/_static/brand/theodolite-social-light.png" alt="Theodolite: an embeddable geo-analytical dashboard and query builder" width="640">
    </picture>
  </a>
</p>

<p align="center">
  <strong>An embeddable geo-analytical dashboard &amp; query builder with a first-class OSGeo map stack.</strong>
</p>

<p align="center">
  <a href="https://github.com/siege-analytics/theodolite/actions/workflows/ci.yml"><img src="https://github.com/siege-analytics/theodolite/actions/workflows/ci.yml/badge.svg?branch=develop" alt="CI"></a>
  <a href="https://siege-analytics.github.io/theodolite/"><img src="https://img.shields.io/badge/docs-GitHub%20Pages-3c5a3a" alt="Documentation"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache%202.0-3c5a3a" alt="License: Apache-2.0"></a>
  <img src="https://img.shields.io/badge/TypeScript-React-3c5a3a" alt="TypeScript + React">
  <img src="https://img.shields.io/badge/maps-OpenLayers%20%2B%20proj4-3c5a3a" alt="OpenLayers + proj4">
  <a href="docs/contract/data-source-contract-v0.md"><img src="https://img.shields.io/badge/data--source%20contract-v0%20draft-b9762f" alt="Data-source contract v0 (draft)"></a>
</p>

---

Theodolite is a query builder plus composable panels (choropleth maps,
charts, tables and top-N lists) with dashboard filters, saved specs and
export. You point it at any backend that implements a small, read-only
**[data-source contract](docs/contract/data-source-contract-v0.md)** and
embed it into any application.

> A theodolite is a surveying instrument for measuring angles across a
> landscape. This one measures everything else across one.

## Why

Every civic or analytical dataset eventually wants the same thing: a
governed, spatial, multi-visualization explorer over data that changes
across geography and time. Theodolite began as a "map-as-lens" interface for
elect.info and was extracted into a standalone, backend-agnostic,
open-source product so any host can reuse it.

- **Spec-driven.** Queries, panels and dashboards are serializable JSON, so
  save, share, URL persistence and export come for free.
- **Backend-agnostic.** Implement the four-part, read-only data-source
  contract and Theodolite works against your data unchanged.
- **Governance stays server-side.** The backend enforces suppression and
  entitlement; Theodolite reads a capabilities descriptor and adapts its UI.
- **OSGeo-first.** OpenLayers and proj4 for equal-area choropleths, ECharts
  for statistical charts, TanStack Table for tables. No Mapbox or Google
  Maps.
- **Embeddable.** `mount()` or the `<theodolite-dashboard>` custom element,
  shipped as one self-contained ES module.

## Quickstart

Run the playground against the bundled mock backend (Node.js 22, pnpm 9):

```sh
git clone https://github.com/siege-analytics/theodolite.git
cd theodolite
pnpm install --frozen-lockfile
pnpm dev        # mock backend on :8787 + Vite playground
```

Or embed a prebuilt bundle from the
[Releases page](https://github.com/siege-analytics/theodolite/releases)
(`embed-<sha>` → `theodolite-embed.js`):

```html
<script type="module" src="/static/theodolite-embed.js"></script>
<theodolite-dashboard data-source-url="https://data-source.example/api"></theodolite-dashboard>
```

## Documentation

**[siege-analytics.github.io/theodolite](https://siege-analytics.github.io/theodolite/)**:
overview, installation, usage, the data-source contract, a generated API
reference, architecture and contributing.

In this repository:

- [Data-source contract v0](docs/contract/data-source-contract-v0.md)
- [Design brief](docs/design/theodolite-design-brief.md) and
  [ADR 0001](docs/adr/0001-scope-and-stack.md)
- [Development, test and build workflow](docs/development.md)

## Packages

| Package | Role |
|---|---|
| `@theodolite/core` | Spec and contract types; `DataSourceClient` |
| `@theodolite/query` | Spec builders and validators, restricted-field omission, filters, CSV/GeoJSON export |
| `@theodolite/geo` | Basemaps, GEOID joins, legend stops, equal-area projection |
| `@theodolite/charts` | ECharts option builders (bar, line, rose, scatter, sankey, timeline) |
| `@theodolite/react` | `QueryWorkbench`, `AgentPage`, map, chart, table and top-N panels |
| `@theodolite/embed` | `mount()`, client factories, `<theodolite-dashboard>` |

The packages are pre-1.0 and not yet published to npm.

## Contributing

`develop` is the default branch and feature pull requests target it.
`main` is the release line, and only `develop`, `release/*` or `hotfix/*`
may merge into it. See [CONTRIBUTING.md](CONTRIBUTING.md), the
[Code of Conduct](CODE_OF_CONDUCT.md) and [SECURITY.md](SECURITY.md).

## License

**Apache-2.0** (see [`LICENSE`](LICENSE)). It was chosen for a
company-originated, widely embeddable open-source product: permissive like
MIT, plus an explicit patent grant and trademark clarity. _Provisional;
confirm before the first public release._

---

<p align="center">
  <a href="https://siegeanalytics.com"><img src="docs/source/_static/brand/siege-mark.svg" alt="Siege Analytics" width="28"></a><br>
  <sub>A <a href="https://siegeanalytics.com">Siege Analytics</a> project</sub><br>
  <sub><strong>Theodolite</strong>: measure everything across the landscape.</sub>
</p>
