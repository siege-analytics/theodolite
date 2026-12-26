/* SPDX-License-Identifier: Apache-2.0 */
import { describe, expect, it } from "vitest";
import type { DashboardFilter, QuerySpec } from "@theodolite/core";
import { applyDashboardFilters, parseAmountInput } from "./filters";

const primary: QuerySpec = {
  select: [{ field: "contributions.amount", agg: "sum", as: "total" }],
  geography: { level: "county", vintage: "2024" },
  grain: ["geoid"],
};

const acs: QuerySpec = {
  select: [{ field: "acs.median_household_income", agg: "value", as: "mhi" }],
  geography: { level: "county", vintage: "2024" },
  grain: ["geoid"],
};

const vintageFilter: DashboardFilter = {
  id: "vintage",
  field: "geography.vintage",
  operator: "=",
  value: "2022",
};

const placeFilter: DashboardFilter = {
  id: "place",
  field: "geoid",
  operator: "=",
  value: "48453",
};

const amountFilter: DashboardFilter = {
  id: "min-amount",
  field: "contributions.amount",
  operator: ">=",
  value: 1_000_000,
};

describe("applyDashboardFilters", () => {
  it("rewrites geography vintage and ANDs place into where", () => {
    const result = applyDashboardFilters(primary, [vintageFilter, placeFilter]);
    expect(result.query.geography.vintage).toBe("2022");
    expect(result.query.where).toEqual({
      combinator: "and",
      rules: [{ field: "geoid", operator: "=", value: "48453" }],
    });
    expect(result.skipped).toEqual([]);
  });

  it("keeps the dataset where and ANDs dashboard rules", () => {
    const withWhere: QuerySpec = {
      ...primary,
      where: {
        combinator: "and",
        rules: [{ field: "name", operator: "=", value: "Travis" }],
      },
    };
    const result = applyDashboardFilters(withWhere, [placeFilter]);
    expect(result.query.where?.rules).toHaveLength(2);
  });

  it("skips contributions.amount on an ACS-only query", () => {
    const result = applyDashboardFilters(acs, [amountFilter, placeFilter]);
    expect(result.skipped.map((filter) => filter.id)).toEqual(["min-amount"]);
    expect(result.query.where?.rules).toEqual([
      { field: "geoid", operator: "=", value: "48453" },
    ]);
  });

  it("treats empty values as no-ops", () => {
    const result = applyDashboardFilters(primary, [
      { id: "place", field: "geoid", operator: "=", value: "" },
    ]);
    expect(result.query.where).toBeUndefined();
    expect(result.skipped).toEqual([]);
  });
});

describe("parseAmountInput", () => {
  it("rejects commas and negative numbers", () => {
    expect(parseAmountInput("1,000")).toEqual({ status: "invalid" });
    expect(parseAmountInput("-3")).toEqual({ status: "invalid" });
    expect(parseAmountInput("12")).toEqual({ status: "ok", value: 12 });
    expect(parseAmountInput("")).toEqual({ status: "empty" });
  });
});
