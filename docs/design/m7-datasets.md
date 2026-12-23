<!-- SPDX-License-Identifier: Apache-2.0 -->
# Design note: Named datasets

## Context

Every panel still embeds a full `QuerySpec`. Databricks dashboards name datasets and bind widgets. Theodolite should do the same.

## Goal

`DashboardSpec.datasets[]` plus `PanelSpec.datasetId`. `dashboardFromQuery` creates one dataset and three bound panels. The playground can bind the map and table to different datasets (full registry vs ACS-only).

## Acceptance

- No inline `PanelSpec.query`
- Copied playground JSON has `datasets` and `datasetId`
- Unit test: three panels share `datasetId` of the single dataset from `dashboardFromQuery`
