<!-- SPDX-License-Identifier: Apache-2.0 -->
# Theodolite — Design Brief

_Comprehensive design for implementers. Self-contained: no knowledge of any particular backend is assumed._

## 1. Product

Theodolite is a **spec-driven, embeddable, geo-analytical dashboard & query-builder product**. A user builds a query with a visual query builder, composes one or more **panels** (maps, charts, tables) over the result, arranges them into a **dashboard**, cross-filters across panels, saves the whole thing as a shareable spec, and exports it (data, image, report, or open-in-GIS). Theodolite consumes a backend through a small **data-source contract** and can be embedded into any host application.

## 2. Design tenets

1. **Spec-driven.** Every user artifact — query, panel, dashboard — is a serializable JSON document. Rendering is a pure function of spec + data. This yields SavedSearch, sharing, deep-linking, export, and testability for free.
2. **Backend-agnostic.** Theodolite knows nothing about FEC/Census/any domain. It knows the contract (§5). Reusability is the contract.
3. **Governance is the server's job.** Theodolite never decides who may see what. The backend enforces suppression/entitlement and advertises a **capabilities descriptor**; Theodolite adapts its UI to it.
4. **OSGeo-first geography.** OpenLayers is the endorsed main map engine; deck.gl is reserved for 3D. Equal-area cartography is honored where it matters.
5. **Embeddable.** Ships as a mountable component with a stable embed API, not a monolithic app.

## 3. Architecture

```
 field registry ──▶ react-querybuilder ──▶ QUERY SPEC ─┐
                                                        ├─▶ semantic query API ─▶ results
 capabilities ─────────────────────────────────────────┘
        │                                    results + geometry
        ▼                                            │
   PANEL SPEC (viz grammar) ──▶ renderers (map / chart / table) ──▶ DASHBOARD
                                       │
                        cross-filter · compose · save · export
```

- **Query spec** — output of `react-querybuilder`, normalized to a **semantic query** (fields + filters + geography + temporal grain + aggregation). Not raw SQL.
- **Panel spec** — a declarative viz config: an ECharts option, a Vega-Lite spec, or an OL/deck layer config, plus the query it binds to.
- **Dashboard spec** — `{ dataSource, queries[], panels[], layout, crossFilter }`. The portable saved artifact.

## 4. Rendering

### 4.1 Geography (OpenLayers-first)

OpenLayers + proj4 is the **main analytical map engine** and the OSGeo anchor. It owns:
- **Choropleths** in **equal-area projection (e.g. EPSG:5070 for the US)** — deck.gl is Web-Mercator-native and cannot render equal-area honestly, so all area-comparison cartography lives here.
- **Point maps, heatmaps** (`Heatmap`, `WebGLPoints`), **vector tiles** (`VectorTile` ← MVT), **raster/COG** (`ol/source/GeoTIFF`, e.g. land-cover), **OGC** WMS/WMTS/WFS/**OGC API Features**, and **draw/measure/select** interactions.
- **Hexmaps**: prefer **server-side binning** (`PostGIS ST_HexagonGrid` → `ST_AsMVT` → OL `VectorTile`); `ol-ext` `HexBin` for interactive client-side binning on small sets.
- **"Open in GIS"**: export the current view/spec as GeoJSON or via **OGC API Features** — a button, not an embedded GIS.

deck.gl is a **reserved 3D overlay only** — extruded choropleths (`ColumnLayer`), 3D hexbin (`HexagonLayer`), 3D arcs (`ArcLayer`) — composited over OL with synchronized view state. 3D reads *height/magnitude*, not area, so its Web-Mercator constraint is acceptable there.

### 4.2 Charts

- **ECharts** — primary. Native **polar/rose**, bar, line, scatter, area, big-data; one serializable option-object per panel.
- **Vega-Lite / Observable Plot** — grammar-of-graphics alternative (both D3-based).
- **D3** — utility modules only (`d3-scale`/`d3-color` for color ramps shared between maps and charts; `d3-contour`/`d3-hexbin` for density) plus a bespoke-viz escape hatch. **Not** the primary renderer.
- **TanStack Table** — tables, pivots, suppressed bins.

### 4.3 Shared scales

Map choropleths and chart axes should draw color/number scales from **one shared scale module** (d3-scale/d3-color) so a variable is shaded identically across a map and a bar chart in the same dashboard.

## 5. Data-source contract

The backend implements four capabilities. Full schemas in [`../contract/data-source-contract-v0.md`](../contract/data-source-contract-v0.md).

1. **Field/metric registry** — the catalog. Each field: logical name, type, unit, available **geographic levels**, available **vintages** (temporal versions), aggregation semantics, **suppression class** (public / bucketed / restricted), provenance.
2. **Semantic query API** — consumes a query spec; returns aggregated tabular results with suppression + entitlement enforced **server-side**.
3. **Geometry / tile API** — MVT (`ST_AsMVT`) + OGC API Features, keyed by `(layer, vintage, zoom)`. Geometry is fetched separately; **values join to geometry client-side by geoid**.
4. **Capabilities descriptor** — entitlement levels, suppression thresholds, whether restricted surfaces exist, supported projections/levels/vintages. One Theodolite build adapts to any backend by reading this.

### 5.1 Contract decisions
- **Semantic, not SQL.** The query API takes a constrained query spec, not raw SQL — this preserves portability and keeps governance server-side.
- **Vocabulary is shared, not per-backend.** For a *saved analysis to be portable across backends*, field names and geographic-level names should come from a shared vocabulary (an ontology of entities/metrics + a standard geographic-level set), not ad-hoc per backend.
- **Joining is server-side.** Cross-domain joins (e.g. money × demographics × geography) are pre-joined into the backend's serving surface / cube. Theodolite is a query+presentation tool, **not** a federation engine; it may point at multiple backends, but each backend presents already-joined fields.

## 6. Governance model (backend-enforced, UI-adaptive)

- **Three surfaces, one data graph:** a **public** surface (aggregates only), an **authenticated analysis** surface (adds restricted/identity data when entitlement allows), and a **staff/admin** surface (not part of the analyst product).
- The distinction between public and authenticated is **restricted/identity data only** — composition, analysis, and export are available to everyone; signing in unlocks restricted rows where entitlement permits.
- **Theodolite enforces nothing.** It reads the capabilities descriptor and (a) hides fields whose suppression class the current entitlement can't see, (b) renders bucketed/suppressed values as such, (c) disables export of restricted fields. The backend's row-level/entitlement layer is the guarantee.

## 7. Packaging, embedding, reuse

- **Repo:** `siege-analytics/theodolite`. **Language:** TypeScript. **UI:** React.
- **Suggested layout:** a pnpm workspace monorepo so hosts can adopt pieces:
  - `packages/core` — spec types, contract client, state, cross-filter engine (framework-agnostic where possible)
  - `packages/geo` — OpenLayers + deck.gl renderers
  - `packages/charts` — ECharts/Vega renderers
  - `packages/query` — react-querybuilder integration + semantic-query mapping
  - `packages/react` — React components (`<Theodolite/>`, panels, builder)
  - `packages/embed` — `mount()` API + Web-Component wrapper for non-React hosts
  - `apps/playground` — dev harness against a mock backend
  - `mock-backend/` — a reference server implementing the contract with fixture data (so the UI is buildable/testable with no real backend)
- **Embed API:** a `mount(el, { dataSourceUrl, dashboardSpec, auth, theme })` function and a `<theodolite-dashboard>` Web Component; iframe+postMessage as a fallback for hard-isolation hosts.
- **Build tooling:** Vite (library mode) for packages; the playground as a Vite app.

## 8. Non-goals
- Not a federation/query engine (joins happen server-side).
- Not an ETL or warehouse tool.
- Not a governance/authorization system (it consumes entitlement decisions).
- Not a desktop-GIS replacement (GIS is an export target).

## 9. Open items to resolve during build
- Embed mechanism specifics per host class (`mount()` vs Web Component vs iframe).
- SSR/first-paint strategy for public, SEO-relevant pages (e.g. Next.js shell vs. host-provided SSR).
- Exact JSON schema versioning strategy for the three specs (they are the public API surface).
- Auth token shape in the embed API and how it maps to the capabilities descriptor.
