<!-- SPDX-License-Identifier: Apache-2.0 -->
# Design note: Map view (basemap and zoom)

## Context

The choropleth always uses OSM and fits to features. Databricks map widgets are weak; Theodolite should let the analyst pick a base layer and zoom in the spec.

## Goal

`PanelSpec.mapView` holds `basemap`, optional `zoom`, min/max zoom. The playground exposes those controls. Copied dashboard JSON includes them.

## Acceptance

- Basemap: OSM, OSM Humanitarian, none
- Zoom field and OpenLayers zoom buttons
- Spec round-trip in playground JSON
- Unit test: `xyzUrlForBasemap("none")` is undefined
