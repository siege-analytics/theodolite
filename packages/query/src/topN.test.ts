/* SPDX-License-Identifier: Apache-2.0 */
import { describe, expect, it } from "vitest";
import type { QueryResponse } from "@theodolite/core";
import { topNRows } from "./topN";

const response: QueryResponse = {
  columns: [
    { key: "geoid", type: "geoid", level: "county" },
    { key: "name", type: "string" },
    { key: "total", type: "money" },
  ],
  rows: [
    { geoid: "48453", name: "Travis, TX", total: 900 },
    { geoid: "48201", name: "Harris, TX", total: 450 },
  ],
  total: 214,
};

describe("topNRows", () => {
  it("labels rank in response order without re-sorting", () => {
    const rows = topNRows(response);
    expect(rows).toEqual([
      {
        rank: 1,
        geoid: "48453",
        name: "Travis, TX",
        value: 900,
        isSoftRendered: false,
        coverageCaveat: undefined,
      },
      {
        rank: 2,
        geoid: "48201",
        name: "Harris, TX",
        value: 450,
        isSoftRendered: false,
        coverageCaveat: undefined,
      },
    ]);
  });

  it("falls back to geoid, then a positional label, when name is missing", () => {
    const noName: QueryResponse = {
      ...response,
      rows: [{ geoid: "48453", total: 900 }, { total: 450 }],
    };
    const rows = topNRows(noName);
    expect(rows[0]?.name).toBe("48453");
    expect(rows[1]?.name).toBe("#2");
  });

  it("leaves value undefined when the response has no numeric measure", () => {
    const noMeasure: QueryResponse = {
      columns: [
        { key: "geoid", type: "geoid" },
        { key: "name", type: "string" },
      ],
      rows: [{ geoid: "48453", name: "Travis, TX" }],
      total: 1,
    };
    expect(topNRows(noMeasure)[0]?.value).toBeUndefined();
  });

  // Soft-render scope for bucketed fields, applied to the top-N panel's single measure column.
  it("marks every row isSoftRendered when the measure column is in softRenderKeys", () => {
    const rows = topNRows(response, { softRenderKeys: ["total"] });
    expect(rows.every((row) => row.isSoftRendered)).toBe(true);
  });

  it("leaves isSoftRendered false when the measure column is not in softRenderKeys", () => {
    const rows = topNRows(response, { softRenderKeys: ["some_other_key"] });
    expect(rows.every((row) => !row.isSoftRendered)).toBe(true);
  });

  it("leaves isSoftRendered false when no softRenderKeys option is passed", () => {
    const rows = topNRows(response);
    expect(rows.every((row) => !row.isSoftRendered)).toBe(true);
  });

  it("carries a per-row coverage_caveat through when the backend sends one", () => {
    const withCaveat: QueryResponse = {
      ...response,
      rows: [
        {
          geoid: "48453",
          name: "Travis, TX",
          total: 900,
          coverage_caveat: "Filing coverage for this cycle is incomplete.",
        },
        { geoid: "48201", name: "Harris, TX", total: 450 },
      ],
    };
    const rows = topNRows(withCaveat);
    expect(rows[0]?.coverageCaveat).toBe(
      "Filing coverage for this cycle is incomplete.",
    );
    expect(rows[1]?.coverageCaveat).toBeUndefined();
  });
});
