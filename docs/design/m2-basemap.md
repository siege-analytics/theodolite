<!-- SPDX-License-Identifier: Apache-2.0 -->
# Design note: OSM base layer under the choropleth

## Context

The playground choropleth is a VectorLayer of five county boxes on a blank canvas. It does not read as a map. OpenStreetMap tiles (via OpenLayers `ol/source/OSM`) are the base layer. No Mapbox, no Google.

## Goal

Streets and coasts show under the colored counties. The view stays on the capabilities equal-area CRS (EPSG:5070); OpenLayers reprojects OSM's Web Mercator tiles.

## Acceptance

- The map has an OSM tile layer under the choropleth.
- Choropleth fills are translucent enough to see the base.
- OSM attribution is visible.
- `pnpm test` and `pnpm typecheck` pass.

## Out of scope

Census TIGER shapes, Mapbox, a second CRS switcher.
