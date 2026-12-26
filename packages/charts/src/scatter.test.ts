/* SPDX-License-Identifier: Apache-2.0 */
import { describe, expect, it } from "vitest";
import type { QueryResponse } from "@theodolite/core";
import { scatterData, scatterOption } from "./scatter";

const response: QueryResponse = {
  columns: [
    { key: "geoid", type: "geoid", level: "county" },
    { key: "name", type: "string" },
    { key: "total", type: "money" },
    { key: "income", type: "money" },
  ],
  rows: [
    { geoid: "48201", name: "Harris", total: 100, income: 50 },
    { geoid: "48453", name: "Travis", total: 80, income: 90 },
  ],
  total: 2,
};

describe("scatterOption", () => {
  it("dims points that are not selected", () => {
    const option = scatterOption(response, "48453") as {
      series: Array<{ data: Array<{ itemStyle: { opacity: number } }> }>;
    };
    expect(option.series[0]?.data[0]?.itemStyle.opacity).toBe(0.35);
    expect(option.series[0]?.data[1]?.itemStyle.opacity).toBe(1);
  });
});

describe("scatterData", () => {
  it("uses explicit axis keys when they exist", () => {
    const data = scatterData(response, "income", "total");
    expect(data[0]?.x).toBe(50);
    expect(data[0]?.y).toBe(100);
  });
});
