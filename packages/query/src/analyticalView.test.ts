/* SPDX-License-Identifier: Apache-2.0 */
import { describe, expect, it } from "vitest";
import { analyticalViewFromUnknown } from "./analyticalView";

function base(): Record<string, unknown> {
  return {
    id: "market",
    title: "Market analytical view",
    geography: { level: "tract", vintage: "2022" },
    dataset: {
      id: "acs",
      title: "ACS",
      query: {
        select: [
          { field: "acs.median_household_income", agg: "value", as: "mhi" },
        ],
        geography: { level: "tract", vintage: "2022" },
        grain: ["geoid"],
      },
    },
    vizKinds: ["map", "chart", "table", "rose"],
    variables: [{ key: "mhi", label: "MHI" }],
  };
}

describe("analyticalViewFromUnknown", () => {
  it("accepts a well-formed spec and keeps its viz kinds + variables", () => {
    const v = analyticalViewFromUnknown(base());
    expect(v).toBeTruthy();
    expect(v?.vizKinds).toEqual(["map", "chart", "table", "rose"]);
    expect(v?.variables).toEqual([{ key: "mhi", label: "MHI" }]);
    expect(v?.dataset.query.select[0]?.as).toBe("mhi");
  });

  it("drops unrecognised viz kinds and malformed variables, de-duping", () => {
    const v = analyticalViewFromUnknown({
      ...base(),
      vizKinds: ["map", "bogus", "chart", "map"],
      variables: [
        { key: "mhi", label: "MHI" },
        { key: "mhi", label: "dupe" },
        { label: "no key" },
        { key: "pop", label: "Population" },
      ],
    });
    expect(v?.vizKinds).toEqual(["map", "chart"]);
    expect(v?.variables).toEqual([
      { key: "mhi", label: "MHI" },
      { key: "pop", label: "Population" },
    ]);
  });

  it("rejects a spec with no usable viz kind or no variable", () => {
    expect(
      analyticalViewFromUnknown({ ...base(), vizKinds: ["bogus"] }),
    ).toBeUndefined();
    expect(
      analyticalViewFromUnknown({ ...base(), variables: [] }),
    ).toBeUndefined();
  });

  it("rejects a dataset whose query is invalid (re-validated, not trusted)", () => {
    expect(
      analyticalViewFromUnknown({
        ...base(),
        dataset: { id: "acs", title: "ACS", query: { not: "a query" } },
      }),
    ).toBeUndefined();
  });

  it("keeps defaultKind/defaultVariable only when they name a listed member", () => {
    const ok = analyticalViewFromUnknown({
      ...base(),
      defaultKind: "table",
      defaultVariable: "mhi",
    });
    expect(ok?.defaultKind).toBe("table");
    expect(ok?.defaultVariable).toBe("mhi");
    const bad = analyticalViewFromUnknown({
      ...base(),
      defaultKind: "rose", // not in this vizKinds list below
      vizKinds: ["map", "chart"],
      defaultVariable: "ghost",
    });
    expect(bad?.defaultKind).toBeUndefined();
    expect(bad?.defaultVariable).toBeUndefined();
  });

  it("is NOT an AnalyticalViewSpec when vizKinds/variables are absent (an AgentPage/Dashboard payload)", () => {
    // AgentPage-shaped (entity/map, no vizKinds/variables)
    expect(
      analyticalViewFromUnknown({
        id: "p",
        title: "t",
        entity: { geoid: "1" },
        geography: { level: "tract", vintage: "2022" },
        datasets: [],
      }),
    ).toBeUndefined();
    // Dashboard-shaped (panels, no vizKinds/variables)
    expect(
      analyticalViewFromUnknown({
        id: "d",
        title: "t",
        datasets: [],
        panels: [],
      }),
    ).toBeUndefined();
  });
});
