/* SPDX-License-Identifier: Apache-2.0 */
import { describe, expect, it } from "vitest";
import type { QueryResponse } from "@theodolite/core";
import { waveTrendOption } from "./waveTrend";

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

describe("waveTrendOption", () => {
  it("is a smoothed, area-filled line keeping a value axis + measure label (NOT a chrome-less sparkline)", () => {
    const option = waveTrendOption(response) as {
      xAxis: { type: string; name: string };
      yAxis: { type: string; name: string };
      series: Array<{
        type: string;
        smooth: boolean;
        areaStyle: unknown;
        data: Array<{ value: number }>;
      }>;
    };
    expect(option.series[0]?.type).toBe("line");
    expect(option.series[0]?.smooth).toBe(true);
    expect(option.series[0]?.areaStyle).toBeDefined();
    // Unlike the sparkline (yAxis.show === false), the wave-trend keeps a labelled value axis.
    expect(option.yAxis.type).toBe("value");
    expect(option.yAxis.name).toBe("mhi");
    // Honesty: the x is RANKED GEOIDS, not time — the axis says so, so the wave
    // is never misread as a time-series trend.
    expect(option.xAxis.type).toBe("category");
    expect(option.xAxis.name).toContain("geoids");
    expect(option.series[0]?.data.map((d) => d.value)).toEqual([100, 50]);
  });

  it("dims points that are not the selected geoid (shared highlight convention)", () => {
    const option = waveTrendOption(response, "48453") as {
      series: Array<{ data: Array<{ itemStyle: { opacity: number } }> }>;
    };
    expect(option.series[0]?.data[0]?.itemStyle.opacity).toBe(0.35);
    expect(option.series[0]?.data[1]?.itemStyle.opacity).toBe(1);
  });
});
