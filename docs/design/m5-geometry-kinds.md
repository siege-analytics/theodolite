<!-- SPDX-License-Identifier: Apache-2.0 -->
# Design note: Seat boxes, points, and Census shapes

## Context

The playground map used local seat boxes. Those stay. County **shapes** must come from a live API, not a GeoJSON file in the repo.

Census **TIGERweb** is free, needs no key, and returns GeoJSON:

`https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/State_County/MapServer/1/query`

Verified: `GEOID IN ('48201', …)` returns the five Texas counties as GeoJSON. CORS allows `http://localhost:5173`.

## Goal

`GET /features/{level}/{vintage}?geometry=seat-box|point|boundary`

- `seat-box` — mock boxes around seats (current)
- `point` — mock seat points
- `boundary` — mock **proxies TIGERweb** and normalizes `GEOID` → `geoid`

The playground has a Geometry control. Default for the draught UI is `boundary`.

## Acceptance

- Switching Geometry redraws the map (boxes, dots, or Census polygons).
- No county shapefile is committed.
- Unit tests cover normalize + `geometry=point` without hitting the network.
- `pnpm test` and `pnpm typecheck` pass.

## Out of scope

Tiles, all US counties, caching beyond HTTP.
