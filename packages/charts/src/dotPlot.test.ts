/* SPDX-License-Identifier: Apache-2.0 */
import { describe, expect, it } from "vitest";
import type { QueryResponse } from "@theodolite/core";
import { dotPlotOption } from "./dotPlot";

const response: QueryResponse = {
  columns: [
    { key: "geoid", type: "geoid", level: "county" },
    { key: "name", type: "string" },
    { key: "mhi", type: "money" },
  ],
  rows: [
    { geoid: "48201", name: "Harris", mhi: 100 },
    { geoid: "48453", name: "Travis", mhi: 50 },
  ],
  total: 2,
};

describe("dotPlotOption", () => {
  it("is a scatter on a category (name) axis — one dot per geoid in response order", () => {
    const option = dotPlotOption(response) as {
      series: Array<{ type: string; data: Array<{ value: [number, number] }> }>;
      yAxis: { type: string; inverse: boolean; data: string[] };
    };
    expect(option.series[0]?.type).toBe("scatter");
    expect(option.yAxis.type).toBe("category");
    expect(option.yAxis.inverse).toBe(true);
    expect(option.yAxis.data).toEqual(["Harris", "Travis"]);
    // value = [measureValue, categoryIndex], index matching barData order.
    expect(option.series[0]?.data.map((d) => d.value)).toEqual([
      [100, 0],
      [50, 1],
    ]);
  });

  it("dims dots that are not the selected geoid (shared highlight convention)", () => {
    const option = dotPlotOption(response, "48453") as {
      series: Array<{ data: Array<{ itemStyle: { opacity: number } }> }>;
    };
    expect(option.series[0]?.data[0]?.itemStyle.opacity).toBe(0.35);
    expect(option.series[0]?.data[1]?.itemStyle.opacity).toBe(1);
  });
});
