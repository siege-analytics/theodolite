<!-- SPDX-License-Identifier: Apache-2.0 -->
# Theodolite

**A reusable, embeddable geo-analytical dashboard & query-builder.** Think *"a dashboard builder with a first-class OSGeo map stack"* — a query builder plus composable panels (maps, charts, tables) with cross-filtering, saved analyses, and export, that you point at any backend implementing a small data contract and embed into any application.

> A theodolite is a surveying instrument for measuring angles across a landscape. This one measures everything else across one.

---

## Origin — one problem, generalized into a reusable good

Theodolite began as the answer to a single, concrete need at **elect.info**: a public **"map-as-lens"** interface where someone can stand on a map, change aperture (a town → a state → the nation), and see how money, votes, people, and local economy move together over the same place and time.

The naive path was to build that as bespoke pages locked inside one application. But the need is *general* — every civic or analytical dataset eventually wants the same thing: a **governed, spatial, multi-visualization explorer** driven by a query builder, over data that changes across geography and time. So instead of a one-off, we extracted the capability into a **standalone, backend-agnostic, open-source product**. One problem, turned into shared infrastructure many applications can reuse — the same ethos as a good data-warehouse template.

elect.info is now simply Theodolite's **first host**, not its owner.

## What it is (and isn't)

- **Is** a spec-driven analytical front-end: a query builder + composable dashboards (maps + charts + tables), cross-filter, saved analyses, export.
- **Is** backend-agnostic. Any warehouse that implements the [data-source contract](docs/contract/data-source-contract-v0.md) can power it.
- **Is** embeddable — mounted into many host applications, not one.
- **Isn't** a GIS clone. Rose plots, time series, and cross-filtered dashboards are the point; desktop GIS (QGIS) is an *export target*, not the product.
- **Isn't** a place where data governance lives. Suppression/entitlement is enforced **server-side** by the backend; Theodolite reads a capabilities descriptor and adapts its UI.

## Rendering stack

**Principle: OpenLayers is the endorsed, main analytical map engine; the whole geo stack is OSGeo. deck.gl is a reserved 3D accessory.**

| Concern | Engine |
|---|---|
| All 2D cartography — choropleths (equal-area), point maps, heatmaps, vector tiles, raster/COG, OGC/WFS, draw/measure/select | **OpenLayers** (+ proj4) |
| 2D hexmaps | **OpenLayers** — server-binned (PostGIS `ST_HexagonGrid` → MVT) preferred; `ol-ext` HexBin for live |
| 3D only — extruded choropleths, 3D hexbin, 3D arcs | **deck.gl** (composited over OL, synced view state) |
| Statistical charts — polar/**rose**, bar, line, scatter, area, small-multiples | **ECharts** (primary) |
| Charts (grammar alternative) | **Vega-Lite** / **Observable Plot** (D3-based) |
| Charts (utilities + escape hatch) | **D3** modules (`d3-scale`, `d3-color`, `d3-contour`, `d3-hexbin`) — not the primary renderer |
| Tables / pivots | **TanStack Table** |
| Query builder | **react-querybuilder** → serializable semantic query |

**OSGeo stack, client → server:** OpenLayers · PROJ/proj4 · PostGIS · GDAL/OGR · GeoServer (optional) · Nominatim/OSM. No Mapbox, no Google.

## Architecture in one line

Everything is a **serializable spec**: `react-querybuilder` → *query spec* → results; a *panel spec* (viz grammar) → renderers; a *dashboard spec* (query + panels + layout + cross-filter) that saves, shares, and exports. That spec-driven core is what makes Theodolite reusable and gives SavedSearch/share/export for free.

See **[docs/design/theodolite-design-brief.md](docs/design/theodolite-design-brief.md)** for the full design and **[docs/contract/data-source-contract-v0.md](docs/contract/data-source-contract-v0.md)** for the backend contract. Build sequence and the first task for an implementing agent live in **[CURSOR_KICKOFF.md](CURSOR_KICKOFF.md)**.

See **[docs/development.md](docs/development.md)** for the current dev/test/build/deploy workflow.

## Branches

- **`develop`** is the default branch. Feature work merges here.
- **`main`** is the release line. Promote with a PR whose head is `develop`.
- Native GitHub branch protection is unavailable on this private repo without GitHub Pro. CI rejects PRs into `main` that are not from `develop` (or `release/*` / `hotfix/*`).

## Status

**Draught on PR 24 (`feature/m10_dashboard_filters`).** Playground: named datasets, choropleth with OSM, bar/line/rose/scatter, table, 12-column layout, dashboard filters, copy/load spec, URL-hash persistence, CSV and GeoJSON export, `mount()`, and `/embed.html` for the custom element. Restricted fields stay out of the public query builder; CSV and GeoJSON omit them when capabilities forbid export. `/tiles` remains a stub.

## License

**Apache-2.0** (see [`LICENSE`](LICENSE)). Chosen as the default for a company-originated, widely-embeddable open-source product: permissive like MIT, plus an explicit patent grant and trademark clarity. _Provisional — confirm before the first public release._
