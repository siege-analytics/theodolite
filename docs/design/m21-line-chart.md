<!-- SPDX-License-Identifier: Apache-2.0 -->
# M21: Line chart panel

## Problem

M3 asked for bar, line, and rose. Bar and rose exist. A teardown that
expects a sequence chart only finds bars.

## Approach

Add `PanelKind` `"line"`. Reuse `barData` (geoid, name, first measure).
`lineOption` is the bar option with `type: "line"`. Click uses the same
shared `selectedGeoid`.

## Alternatives rejected

A time-series axis needs a date column the mock does not return.
Encoding line as a flag on `chart` would mix two renderers in one
kind.

## Blast radius

- core PanelKind: MEDIUM (parser, layout, seed)
- charts: LOW (new module)
- react: LOW (tile + add button)

## Scope boundary

No dual-axis, no vintage animation.
