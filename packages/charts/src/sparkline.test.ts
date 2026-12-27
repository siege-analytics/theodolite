/* SPDX-License-Identifier: Apache-2.0 */
import { describe, expect, it } from "vitest";
import type { QueryResponse } from "@theodolite/core";
import { sparklineOption } from "./sparkline";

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

describe("sparklineOption", () => {
  it("is a compact chrome-free line: no axis labels, no symbols", () => {
    const option = sparklineOption(response) as {
      xAxis: { show: boolean };
      yAxis: { show: boolean };
      series: Array<{ type: string; showSymbol: boolean; areaStyle: unknown }>;
    };
    expect(option.xAxis.show).toBe(false);
    expect(option.yAxis.show).toBe(false);
    expect(option.series[0]?.type).toBe("line");
    expect(option.series[0]?.showSymbol).toBe(false);
    expect(option.series[0]?.areaStyle).toBeDefined();
  });

  it("dims points that are not the selected geoid (shared highlight convention)", () => {
    const option = sparklineOption(response, "48453") as {
      series: Array<{ data: Array<{ itemStyle: { opacity: number } }> }>;
    };
    expect(option.series[0]?.data[0]?.itemStyle.opacity).toBe(0.35);
    expect(option.series[0]?.data[1]?.itemStyle.opacity).toBe(1);
  });
});
