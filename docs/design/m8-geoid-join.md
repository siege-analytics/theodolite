<!-- SPDX-License-Identifier: Apache-2.0 -->
# Design note: Relate datasets on geoid

## Context

Two datasets can already bind to different panels. They do not overlay on the map. Databricks-style dashboards need a join key; for Theodolite that key is `geoid`.

## Goal

`DashboardSpec.relations` records a geoid join. The map can draw a second dataset as an overlay. Clicking a county still highlights every panel whose dataset has that geoid (already true via shared selection).

## Acceptance

- `joinByGeoid` unit test on two query results
- Map overlay stroke for the related dataset
- Copied spec includes `relations` when overlay is set
