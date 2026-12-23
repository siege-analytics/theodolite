/* SPDX-License-Identifier: Apache-2.0 */
import { describe, expect, it } from "vitest";
import type { QueryResponse } from "@theodolite/core";
import { barData, barOption } from "./bar";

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

describe("barData", () => {
  it("uses name and first measure", () => {
    expect(barData(response)).toEqual([
      { geoid: "48201", name: "Harris", value: 100 },
      { geoid: "48453", name: "Travis", value: 50 },
    ]);
  });
});

describe("barOption", () => {
  it("dims bars that are not selected", () => {
    const option = barOption(response, "48453") as {
      series: Array<{ data: Array<{ itemStyle: { opacity: number } }> }>;
    };
    expect(option.series[0]?.data[0]?.itemStyle.opacity).toBe(0.35);
    expect(option.series[0]?.data[1]?.itemStyle.opacity).toBe(1);
  });
});
