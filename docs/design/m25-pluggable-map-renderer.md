<!-- SPDX-License-Identifier: Apache-2.0 -->
# M25: Pluggable map renderer (OpenLayers default, MapLibre opt-in)

## Problem

Theodolite's choropleth map is rendered only by `ChoroplethMap` (OpenLayers).
OpenLayers is the right *default* — it renders in an equal-area projection, so
area comparison across large, differently-sized geographies (counties, states,
nation) is honest, which is the whole point of a civic choropleth (see the
design brief, §4.1). But some host applications are already committed to a
different map engine and basemap stack (e.g. a self-hosted MapLibre GL +
vector-tile basemap) and cannot introduce a second map engine, or render maps
local enough (a metro, a trade area) that an equal-area projection is not
required. Those hosts had no way to drive an `AgentPage` map with their own
engine without forking.

## Approach

Make the map renderer a **pluggable seam**, without changing the default.

1. **`ChoroplethMapProps`** — the inline prop object of `ChoroplethMap` is
   promoted to an exported interface of engine-agnostic data (`features`,
   `response`, `projectionCode`, `selectedGeoid`, `mapView`, `overlayResponse`,
   `overlayTitle`, `onSelect`). No OpenLayers type crosses it. This is the
   contract any renderer implements.
2. **`AgentPage` gains a `mapComponent` prop**, a
   `ComponentType<ChoroplethMapProps>` defaulting to `ChoroplethMap`. A host
   selects an engine by passing a conforming component; everything else
   (governance, cross-filter, facet panels) is unchanged. Absent the prop,
   behavior is byte-for-byte what it was — OpenLayers.
3. **`MapLibreChoroplethMap`** — an opt-in sibling renderer implementing the
   identical props with MapLibre GL. It is exported only from the dedicated
   **`@theodolite/react/maplibre`** entry, never the package root, so hosts on
   the OpenLayers default never pull `maplibre-gl` into their bundle (the embed
   bundle is unaffected — verified: it does not grow).

```tsx
import { AgentPage } from "@theodolite/react";
import { MapLibreChoroplethMap } from "@theodolite/react/maplibre";

// OpenLayers (default, equal-area) — unchanged:
<AgentPage client={client} spec={spec} />

// MapLibre GL (opt-in, Web-Mercator):
<AgentPage client={client} spec={spec} mapComponent={MapLibreChoroplethMap} />;
```

## The equal-area trade-off (why opt-in, not a replacement)

MapLibre GL is **Web-Mercator-native and cannot render equal-area**. The
MapLibre renderer therefore renders in Web Mercator; it accepts `projectionCode`
for contract parity but does not change the projection. That is exactly why
OpenLayers stays the *default* and MapLibre is an opt-in choice a host makes
knowingly — not a swap of the endorsed cartography. The renderer reuses the
same measure-join, legend, and hover-label helpers from `@theodolite/geo` as
the OpenLayers renderer, so values, colour ramp, cross-filter selection, and
hover behavior match; only the projection and engine differ.

The host loads MapLibre's stylesheet once in its own app
(`import "maplibre-gl/dist/maplibre-gl.css"`); the component does not import it,
to stay side-effect-light for bundlers.

## Out of scope

- **First-party basemap allowlist.** `BasemapId` is still `osm | osm-hot |
  none`, and the MapLibre renderer mirrors the OpenLayers renderer's existing
  external-OSM raster behavior for parity (expanding `{a-c}` subdomain tokens,
  which MapLibre does not expand itself). Letting a host inject its own
  first-party basemap/style is a separate, lower-priority change and is
  deliberately not bundled here.
- **QueryWorkbench / PanelTile.** This slice makes only `AgentPage`'s map
  pluggable. The free-form editor still renders `ChoroplethMap` directly;
  threading the same seam through `PanelTile` (and the `<theodolite-dashboard>`
  embed element) is a follow-up.

## Acceptance

- `ChoroplethMapProps` is exported from `@theodolite/react`.
- `AgentPage` renders an injected `mapComponent` and falls back to
  `ChoroplethMap` when none is passed, with no other behavior change. Covered by
  `AgentPage.renderer.test.tsx` (asserts the injected renderer receives the
  gated map response, the joined geometry, and the cross-filter callback).
- `MapLibreChoroplethMap` is exported from `@theodolite/react/maplibre` only;
  the package root and the embed bundle do not import `maplibre-gl`.
- `pnpm typecheck`, `pnpm test`, `pnpm lint`, `pnpm format:check`, and
  `pnpm --filter @theodolite/embed build` all pass.

## Falsification

Revert this slice: `ChoroplethMapProps` and the `mapComponent` prop disappear,
so `AgentPage` can render maps only through the hard-wired OpenLayers
`ChoroplethMap`; a host on a different map engine has no seam and must fork.
`AgentPage.renderer.test.tsx` no longer compiles (no `mapComponent`), and the
`@theodolite/react/maplibre` entry is gone.
