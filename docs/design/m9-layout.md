<!-- SPDX-License-Identifier: Apache-2.0 -->
# Design note: Layout, extra panels, per-dataset query

## Context

Dropdowns freeze because the OpenLayers map is torn down on every selection/overlay/basemap change, including while TIGER polygons are parsed. The playground is still one query builder and a fixed map+chart+table.

## Goal

- Map instance survives dropdown changes (style/basemap/zoom updates only).
- Each dataset has its own where-clause; the builder edits one dataset at a time.
- Panels live on a 12-column grid. Users can add map/chart/table panels and shift them.

## Acceptance

- Changing overlay/basemap/dataset does not recreate the OL map from GeoJSON.
- Query builder is scoped to a selected dataset.
- Add chart/table/map; move left/right/up/down; spec JSON includes `layout`.
