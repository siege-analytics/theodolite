/* SPDX-License-Identifier: Apache-2.0 */
import { describe, expect, it } from "vitest";
import type { QueryResponse } from "@theodolite/core";
import { lineOption } from "./line";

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

describe("lineOption", () => {
  it("dims points that are not selected", () => {
    const option = lineOption(response, "48453") as {
      series: Array<{
        type: string;
        data: Array<{ itemStyle: { opacity: number } }>;
      }>;
    };
    expect(option.series[0]?.type).toBe("line");
    expect(option.series[0]?.data[0]?.itemStyle.opacity).toBe(0.35);
    expect(option.series[0]?.data[1]?.itemStyle.opacity).toBe(1);
  });
});
