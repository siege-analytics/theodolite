/* SPDX-License-Identifier: Apache-2.0 */
import { describe, expect, it } from "vitest";
import { nextLayout, shiftLayout } from "./layout";
import type { PanelSpec } from "@theodolite/core";

describe("shiftLayout", () => {
  it("stops at the left edge and right edge of a 12-column grid", () => {
    const layout = { x: 1, y: 2, w: 6, h: 8 };
    expect(shiftLayout(layout, "left").x).toBe(0);
    expect(shiftLayout({ x: 0, y: 2, w: 6, h: 8 }, "left").x).toBe(0);
    expect(shiftLayout(layout, "right").x).toBe(2);
    expect(shiftLayout({ x: 10, y: 0, w: 6, h: 8 }, "right").x).toBe(6);
  });
});

describe("nextLayout", () => {
  it("places a new panel below existing ones", () => {
    const panels: PanelSpec[] = [
      {
        id: "map",
        title: "Map",
        kind: "map",
        datasetId: "primary",
        layout: { x: 0, y: 0, w: 6, h: 8 },
      },
    ];
    expect(nextLayout(panels, "chart")).toEqual({ x: 0, y: 8, w: 6, h: 8 });
  });

  it("gives a topN panel the compact list height, like table/rose/scatter", () => {
    const panels: PanelSpec[] = [
      {
        id: "map",
        title: "Map",
        kind: "map",
        datasetId: "primary",
        layout: { x: 0, y: 0, w: 6, h: 8 },
      },
    ];
    expect(nextLayout(panels, "topN")).toEqual({ x: 0, y: 8, w: 6, h: 6 });
  });
});
