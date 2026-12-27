/* SPDX-License-Identifier: Apache-2.0 */
import { describe, expect, it } from "vitest";
import type { QueryResponse } from "@theodolite/core";
import { histogramBins, histogramOption } from "./histogram";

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

describe("histogramBins", () => {
  it("returns no bins for empty input", () => {
    expect(histogramBins([])).toEqual([]);
  });

  it("returns a single degenerate bin when all values are equal", () => {
    expect(histogramBins([5, 5, 5])).toEqual([{ lo: 5, hi: 5, count: 3 }]);
  });

  it("buckets into equal-width bins with every value counted (max closes into the top bin)", () => {
    const bins = histogramBins([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 5);
    expect(bins).toHaveLength(5);
    // widths of 2 over [0,10]; total count conserved; the max (10) lands in the LAST bin.
    expect(bins.reduce((n, b) => n + b.count, 0)).toBe(11);
    expect(bins[4]?.hi).toBe(10);
    expect(bins[4]?.count).toBeGreaterThan(0);
  });
});

describe("histogramOption", () => {
  it("is a distribution bar over binned values (count on y)", () => {
    const option = histogramOption(resp([10, 20, 20, 30, 90])) as {
      series: Array<{ type: string; data: Array<{ value: number }> }>;
      yAxis: { name: string };
    };
    expect(option.series[0]?.type).toBe("bar");
    expect(option.yAxis.name).toBe("count");
    const total = option.series[0]?.data.reduce((n, d) => n + d.value, 0);
    expect(total).toBe(5); // every geoid's value is counted into exactly one bin
  });

  it("highlights the bin containing the selected geoid's value, dimming the rest", () => {
    // 0..100 → with a low selected value, the first bin is lit and a far bin dimmed.
    const option = histogramOption(resp([0, 25, 50, 75, 100]), "10000") as {
      series: Array<{ data: Array<{ itemStyle: { opacity: number } }> }>;
    };
    const ops = option.series[0]?.data.map((d) => d.itemStyle.opacity) ?? [];
    expect(ops[0]).toBe(1); // bin holding value 0 (geoid 10000)
    expect(ops.some((o) => o === 0.35)).toBe(true); // other bins dimmed
  });
});
