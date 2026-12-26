<!-- SPDX-License-Identifier: Apache-2.0 -->
# M17: Choropleth measure and legend

## Problem

The map always colors `firstMeasureKey`. A dashboard that already joins
contributions and ACS income cannot show income on the map without
reordering query columns. The legend is a sentence, so a reviewer
cannot see the Blues ramp.

## Approach

1. Add optional `measureKey` on `MapViewSpec`.
2. Resolve it with `resolveMeasureKey`: use the preferred key when it
   is in `measureKeys`, otherwise the first measure.
3. Thread that key through `paintStyle` and the legend so they cannot
   diverge.
4. Render five sequential swatches from the same Blues scale.

## Alternatives rejected

A panel-level `choropleth` object like `scatter` would duplicate map
state that already lives on `mapView`. A new color library is out of
scope; the map already uses `d3-scale` Blues.

## Blast radius

- `MapViewSpec`: MEDIUM (panel parser, PanelTile, ChoroplethMap)
- `paintStyle`: LOW (local to ChoroplethMap)
- `firstMeasureKey`: LOW (callers keep working)

## Scope boundary

Not in this change: overlay measure picker, other ramps, hover
tooltips, quantile breaks.
