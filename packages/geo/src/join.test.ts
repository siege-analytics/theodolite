/* SPDX-License-Identifier: Apache-2.0 */
import { describe, expect, it } from "vitest";
import type { QueryResponse } from "@theodolite/core";
import {
  extentOf,
  firstMeasureKey,
  hoverLabel,
  joinByGeoid,
  legendStops,
  resolveMeasureKey,
  valuesByGeoid,
} from "./join";

const response: QueryResponse = {
  columns: [
    { key: "geoid", type: "geoid", level: "county" },
    { key: "name", type: "string" },
    { key: "total", type: "money" },
  ],
  rows: [
    { geoid: "48201", name: "Harris", total: 1_880_300 },
    { geoid: "48453", name: "Travis", total: 1_284_500 },
  ],
  total: 5,
};

describe("valuesByGeoid", () => {
  it("maps geoid to the measure and skips missing features", () => {
    const values = valuesByGeoid(response, "total");
    expect(values.get("48201")).toBe(1_880_300);
    expect(values.has("48029")).toBe(false);
  });
});

describe("firstMeasureKey", () => {
  it("skips geoid and name", () => {
    expect(firstMeasureKey(response)).toBe("total");
  });
});

describe("resolveMeasureKey", () => {
  it("uses a preferred key when it exists", () => {
    const twoMeasures: QueryResponse = {
      ...response,
      columns: [...response.columns, { key: "income", type: "money" }],
      rows: response.rows.map((row) => ({ ...row, income: 50_000 })),
    };
    expect(resolveMeasureKey(twoMeasures, "income")).toBe("income");
    expect(resolveMeasureKey(twoMeasures, "missing")).toBe("total");
  });
});

describe("legendStops", () => {
  it("splits a domain into inclusive stops", () => {
    expect(legendStops([0, 4], 5)).toEqual([0, 1, 2, 3, 4]);
  });
});

describe("hoverLabel", () => {
  it("joins name, measure, and rounded value", () => {
    expect(hoverLabel("Harris", "total", 1880.4)).toBe("Harris: total 1880");
    expect(hoverLabel("Harris", undefined, 10)).toBe("Harris");
  });
});

describe("extentOf", () => {
  it("returns min and max", () => {
    expect(extentOf(valuesByGeoid(response, "total"))).toEqual([
      1_284_500, 1_880_300,
    ]);
  });
});

describe("joinByGeoid", () => {
  it("keeps left and right measures on the same geoid", () => {
    const income: QueryResponse = {
      columns: [
        { key: "geoid", type: "geoid", level: "county" },
        { key: "name", type: "string" },
        { key: "mhi", type: "money" },
      ],
      rows: [
        { geoid: "48201", name: "Harris", mhi: 66_450 },
        { geoid: "48029", name: "Bexar", mhi: 64_800 },
      ],
      total: 2,
    };
    const joined = joinByGeoid(response, income);
    expect(joined.find((row) => row.geoid === "48201")).toEqual({
      geoid: "48201",
      left: 1_880_300,
      right: 66_450,
    });
    expect(joined.find((row) => row.geoid === "48453")?.right).toBeUndefined();
    expect(joined.find((row) => row.geoid === "48029")?.left).toBeUndefined();
  });
});
