/* SPDX-License-Identifier: Apache-2.0 */
import type { PanelKind, PanelLayout, PanelSpec } from "@theodolite/core";

export const GRID_COLUMNS = 12;

export function defaultLayoutForIndex(
  _kind: PanelKind,
  index: number,
): PanelLayout {
  if (index === 0) {
    return { x: 0, y: 0, w: 6, h: 8 };
  }
  if (index === 1) {
    return { x: 6, y: 0, w: 6, h: 8 };
  }
  return { x: 0, y: 8, w: 12, h: 6 };
}

export function nextLayout(
  panels: readonly PanelSpec[],
  kind: PanelKind,
): PanelLayout {
  if (panels.length === 0) {
    return defaultLayoutForIndex(kind, 0);
  }
  const bottom = panels.reduce((max, panel) => {
    const layout = panel.layout ?? defaultLayoutForIndex(panel.kind, 0);
    return Math.max(max, layout.y + layout.h);
  }, 0);
  return {
    x: 0,
    y: bottom,
    w: kind === "table" ? 12 : 6,
    h:
      kind === "table" ||
      kind === "rose" ||
      kind === "scatter" ||
      kind === "topN"
        ? 6
        : 8,
  };
}

export function shiftLayout(
  layout: PanelLayout,
  direction: "left" | "right" | "up" | "down",
): PanelLayout {
  if (direction === "left") {
    return { ...layout, x: Math.max(0, layout.x - 1) };
  }
  if (direction === "right") {
    return { ...layout, x: Math.min(GRID_COLUMNS - layout.w, layout.x + 1) };
  }
  if (direction === "up") {
    return { ...layout, y: Math.max(0, layout.y - 1) };
  }
  return { ...layout, y: layout.y + 1 };
}
