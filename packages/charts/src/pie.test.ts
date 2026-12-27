/* SPDX-License-Identifier: Apache-2.0 */
import { describe, expect, it } from "vitest";
import type { QueryResponse } from "@theodolite/core";
import { pieOption } from "./pie";

const response: QueryResponse = {
  columns: [
    { key: "geoid", type: "geoid", level: "county" },
    { key: "name", type: "string" },
    { key: "total", type: "money" },
  ],
  rows: [
    { geoid: "48201", name: "Harris", total: 100 },
    { geoid: "48453", name: "Travis", total: 50 },
  ],
  total: 2,
};

describe("pieOption", () => {
  it("is an angle-encoded pie/donut (NOT a nightingale rose)", () => {
    const option = pieOption(response) as {
      series: Array<{ type: string; roseType?: unknown; radius: unknown }>;
    };
    expect(option.series[0]?.type).toBe("pie");
    // A plain pie encodes share by ANGLE — it must NOT set roseType (that is the
    // area-encoded rose), which is the one thing distinguishing it from rose.ts.
    expect(option.series[0]?.roseType).toBeUndefined();
    // Donut: an inner + outer radius (a hole), not a solid disc.
    expect(option.series[0]?.radius).toEqual(["40%", "70%"]);
  });

  it("carries name + value per slice from the shared barData extraction", () => {
    const option = pieOption(response) as {
      series: Array<{ data: Array<{ name: string; value: number }> }>;
    };
    expect(option.series[0]?.data.map((d) => [d.name, d.value])).toEqual([
      ["Harris", 100],
      ["Travis", 50],
    ]);
  });

  it("dims slices that are not the selected geoid (shared highlight convention)", () => {
    const option = pieOption(response, "48453") as {
      series: Array<{ data: Array<{ itemStyle: { opacity: number } }> }>;
    };
    expect(option.series[0]?.data[0]?.itemStyle.opacity).toBe(0.35);
    expect(option.series[0]?.data[1]?.itemStyle.opacity).toBe(1);
  });
});
