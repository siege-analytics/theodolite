/* SPDX-License-Identifier: Apache-2.0 */
import { describe, expect, it } from "vitest";
import type { QueryResponse } from "@theodolite/core";
import { roseOption } from "./rose";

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

describe("roseOption", () => {
  it("dims petals that are not selected", () => {
    const option = roseOption(response, "48453") as {
      series: Array<{ data: Array<{ itemStyle: { opacity: number } }> }>;
    };
    expect(option.series[0]?.data[0]?.itemStyle.opacity).toBe(0.35);
    expect(option.series[0]?.data[1]?.itemStyle.opacity).toBe(1);
  });

  it("returns an empty series when there are no measures", () => {
    const option = roseOption({
      columns: [{ key: "geoid", type: "geoid", level: "county" }],
      rows: [{ geoid: "48201" }],
      total: 1,
    }) as { series: Array<{ data: unknown[] }> };
    expect(option.series[0]?.data).toEqual([]);
  });
});
