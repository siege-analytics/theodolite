<!-- SPDX-License-Identifier: Apache-2.0 -->
# M18: Map hover caption

## Problem

Click selects a county. There is no hover readout, so a reviewer
cannot read the painted value without opening the table.

## Approach

Add `hoverLabel(name, measureKey, value)` and an OpenLayers Overlay
updated on `pointermove`. Values come from a ref so the map is not
recreated when the measure changes.

## Scope boundary

No sticky tooltip, no overlay-dataset values in the caption, no
touch-only fallback beyond the existing click select.
