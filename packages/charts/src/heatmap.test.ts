/* SPDX-License-Identifier: Apache-2.0 */
import { describe, expect, it } from "vitest";
import type { QueryResponse } from "@theodolite/core";
import { heatmapModel, heatmapOption } from "./heatmap";

function resp(measures: string[], rows = 2): QueryResponse {
  const names = ["Harris", "Travis", "Bexar"];
  const geoids = ["48201", "48453", "48029"];
  return {
    columns: [
      { key: "geoid", type: "geoid", level: "county" },
      { key: "name", type: "string" },
      ...measures.map((m) => ({ key: m, type: "money" as const })),
    ],
    rows: Array.from({ length: rows }, (_, r) => ({
      geoid: geoids[r]!,
      name: names[r]!,
      ...Object.fromEntries(measures.map((m, i) => [m, (r + 1) * 10 + i])),
    })),
    total: rows,
  };
}

describe("heatmapModel", () => {
  it("builds a rows × measures matrix (y=rows, x=measures) with a cell per numeric value", () => {
    const m = heatmapModel(resp(["mhi", "pop", "rent"], 2));
    expect(m.xCats).toEqual(["mhi", "pop", "rent"]); // measures = columns
    expect(m.yCats).toEqual(["Harris", "Travis"]); // row names = rows
    expect(m.cells).toHaveLength(6); // 2 rows × 3 measures, all numeric
    // [x,y,value]: Harris/mhi = 10, Travis/rent = 22
    const harrisMhi = m.cells.find((c) => c.x === 0 && c.y === 0);
    expect(harrisMhi?.value).toBe(10);
    expect(harrisMhi?.geoid).toBe("48201");
    expect(m.cells.find((c) => c.x === 2 && c.y === 1)?.value).toBe(22);
    expect(m.min).toBe(10);
    expect(m.max).toBe(22);
  });

  it("degrades to a one-column heatmap for a single-measure dataset (the MHI poc shape)", () => {
    const m = heatmapModel(resp(["mhi"], 2));
    expect(m.xCats).toEqual(["mhi"]);
    expect(m.cells).toHaveLength(2);
  });

  it("OMITS a non-numeric/suppressed cell (honest-empty, never a fabricated 0)", () => {
    const r = resp(["mhi"], 1);
    (r.rows[0] as Record<string, unknown>)["mhi"] = null; // suppressed
    const m = heatmapModel(r);
    expect(m.cells).toHaveLength(0);
    expect(m.min).toBe(0); // empty domain → 0/0, not Infinity
    expect(m.max).toBe(0);
  });
});

describe("heatmapOption", () => {
  it("is a heatmap series with category axes + a visualMap over the value domain", () => {
    const opt = heatmapOption(resp(["mhi", "pop"], 2)) as {
      series: Array<{ type: string; data: unknown[] }>;
      xAxis: { type: string; data: string[] };
      yAxis: { type: string; data: string[] };
      visualMap: { min: number; max: number };
    };
    expect(opt.series[0]?.type).toBe("heatmap");
    expect(opt.xAxis.type).toBe("category");
    expect(opt.yAxis.type).toBe("category");
    expect(opt.xAxis.data).toEqual(["mhi", "pop"]);
    expect(opt.series[0]?.data).toHaveLength(4); // 2×2
    expect(opt.visualMap.min).toBe(10);
    expect(opt.visualMap.max).toBe(21);
  });

  it("dims cells not in the selected row (shared highlight convention)", () => {
    const opt = heatmapOption(resp(["mhi", "pop"], 2), "48453") as {
      series: Array<{
        data: Array<{ value: number[]; itemStyle: { opacity: number } }>;
      }>;
    };
    const data = opt.series[0]!.data;
    // Harris cells (geoid 48201, not selected) dimmed; Travis (48453) full.
    const harris = data.filter((d) => d.value[1] === 0);
    const travis = data.filter((d) => d.value[1] === 1);
    expect(harris.every((d) => d.itemStyle.opacity === 0.35)).toBe(true);
    expect(travis.every((d) => d.itemStyle.opacity === 1)).toBe(true);
  });
});
