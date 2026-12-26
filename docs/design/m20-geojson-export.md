<!-- SPDX-License-Identifier: Apache-2.0 -->
# M20: GeoJSON table export

## Problem

Capabilities list `geojson`. The table only emits CSV. A teardown that
wants QGIS has to rebuild the join by hand.

## Approach

`featureCollectionFromResponse` copies query rows into GeoJSON Features.
Geometry comes from the already-fetched FeatureCollection, keyed by
`geoid`. Restricted keys reuse the CSV omit list.

## Alternatives rejected

Calling `/features` again on click would race the map's geometry kind.
A new GIS HTTP route is M6 OGC, not this draught.

## Blast radius

- query package: LOW (new helper + test)
- ResultTable: LOW (second download button)
- Dashboard canvas props: LOW (pass formats)

## Scope boundary

No XLSX, no shapefile, no `/tiles` MVT.
