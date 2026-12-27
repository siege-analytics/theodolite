/* SPDX-License-Identifier: Apache-2.0 */
import { describe, expect, it } from "vitest";
import type { QueryResponse } from "@theodolite/core";
import { statusPanelModel } from "./statusPanel";

function resp(values: number[]): QueryResponse {
  return {
    columns: [
      { key: "geoid", type: "geoid", level: "county" },
      { key: "name", type: "string" },
      { key: "mhi", type: "money" },
    ],
    rows: values.map((v, i) => ({
      geoid: String(10000 + i),
      name: `c${i}`,
      mhi: v,
    })),
    total: values.length,
  };
}

function tile(m: ReturnType<typeof statusPanelModel>, label: string) {
  return m.tiles.find((t) => t.label === label)?.value;
}

describe("statusPanelModel", () => {
  it("computes count + min/max/mean/median of the primary measure", () => {
    const m = statusPanelModel(resp([10, 20, 30, 40]));
    expect(m.measure).toBe("mhi");
    expect(tile(m, "Geoids")).toBe(4);
    expect(tile(m, "Min")).toBe(10);
    expect(tile(m, "Max")).toBe(40);
    expect(tile(m, "Mean")).toBe(25);
    expect(tile(m, "Median")).toBe(25); // even count → average of middle two (20,30)
  });

  it("odd count takes the middle value as the median", () => {
    expect(tile(statusPanelModel(resp([10, 20, 90])), "Median")).toBe(20);
  });

  it("yields null-valued stat tiles (not fabricated zeros) for an empty response", () => {
    const m = statusPanelModel(resp([]));
    expect(tile(m, "Geoids")).toBe(0);
    for (const label of ["Min", "Max", "Mean", "Median"]) {
      expect(tile(m, label)).toBeNull();
    }
    expect(m.selected).toBeUndefined();
  });

  it("surfaces the selected geoid's value when one is picked", () => {
    const m = statusPanelModel(resp([10, 20, 30]), "10001");
    expect(m.selected).toEqual({ name: "c1", value: 20 });
  });
});
