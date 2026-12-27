/* SPDX-License-Identifier: Apache-2.0 */
import { describe, expect, it } from "vitest";
import type { QueryResponse } from "@theodolite/core";
import { facetByMeasure } from "./facetGrid";

function resp(measures: string[]): QueryResponse {
  return {
    columns: [
      { key: "geoid", type: "geoid", level: "county" },
      { key: "name", type: "string" },
      ...measures.map((m) => ({ key: m, type: "money" as const })),
    ],
    rows: [
      {
        geoid: "48201",
        name: "Harris",
        ...Object.fromEntries(measures.map((m, i) => [m, 100 + i])),
      },
      {
        geoid: "48453",
        name: "Travis",
        ...Object.fromEntries(measures.map((m, i) => [m, 50 + i])),
      },
    ],
    total: 2,
  };
}

describe("facetByMeasure", () => {
  it("yields one facet per measure, each a bar titled by its measure", () => {
    const facets = facetByMeasure(resp(["mhi", "pop", "rent"]));
    expect(facets.map((f) => f.measure)).toEqual(["mhi", "pop", "rent"]);
    for (const f of facets) {
      const opt = f.option as {
        title: { text: string };
        series: Array<{ type: string; data: unknown[] }>;
      };
      expect(opt.title.text).toBe(f.measure);
      expect(opt.series[0]?.type).toBe("bar");
      expect(opt.series[0]?.data).toHaveLength(2); // one bar per geoid row
    }
  });

  it("degrades to a single facet for a one-measure dataset (the MHI poc shape)", () => {
    const facets = facetByMeasure(resp(["mhi"]));
    expect(facets).toHaveLength(1);
    expect(facets[0]?.measure).toBe("mhi");
  });

  it("dims the non-selected geoid in every facet (shared highlight convention)", () => {
    const facets = facetByMeasure(resp(["mhi", "pop"]), "48453");
    for (const f of facets) {
      const data = (
        f.option as {
          series: Array<{ data: Array<{ itemStyle: { opacity: number } }> }>;
        }
      ).series[0]?.data;
      expect(data?.[0]?.itemStyle.opacity).toBe(0.35); // Harris (not selected)
      expect(data?.[1]?.itemStyle.opacity).toBe(1); // Travis (selected)
    }
  });
});
