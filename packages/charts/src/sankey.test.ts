/* SPDX-License-Identifier: Apache-2.0 */
import { describe, expect, it } from "vitest";
import { sankeyOption, type SankeyLink, type SankeyNode } from "./sankey";

const nodes: readonly SankeyNode[] = [
  { id: "c1", name: "Committee A" },
  { id: "r1", name: "Direct-to-candidate" },
  { id: "r2", name: "Independent expenditure" },
];

const links: readonly SankeyLink[] = [
  { source: "c1", target: "r1", value: 100 },
  { source: "c1", target: "r2", value: 40 },
];

describe("sankeyOption", () => {
  it("builds an ECharts sankey series from known nodes and links", () => {
    const option = sankeyOption(nodes, links) as {
      series: Array<{
        type: string;
        data: Array<{ name: string }>;
        links: Array<{ source: string; target: string; value: number }>;
      }>;
    };
    expect(option.series[0]?.type).toBe("sankey");
    expect(option.series[0]?.data).toEqual([
      { name: "Committee A" },
      { name: "Direct-to-candidate" },
      { name: "Independent expenditure" },
    ]);
    expect(option.series[0]?.links).toEqual([
      { source: "Committee A", target: "Direct-to-candidate", value: 100 },
      {
        source: "Committee A",
        target: "Independent expenditure",
        value: 40,
      },
    ]);
  });

  it("drops a link whose source or target id has no matching node", () => {
    const option = sankeyOption(nodes, [
      { source: "c1", target: "unknown", value: 5 },
    ]) as { series: Array<{ links: unknown[] }> };
    expect(option.series[0]?.links).toEqual([]);
  });

  it("returns an empty series when there are no nodes or links", () => {
    const option = sankeyOption([], []) as {
      series: Array<{ data: unknown[]; links: unknown[] }>;
    };
    expect(option.series[0]?.data).toEqual([]);
    expect(option.series[0]?.links).toEqual([]);
  });

  it("renders nodes with no links as a valid, non-crashing option (single-side-empty)", () => {
    const option = sankeyOption(nodes, []) as {
      series: Array<{ data: unknown[]; links: unknown[] }>;
    };
    expect(option.series[0]?.data).toHaveLength(3);
    expect(option.series[0]?.links).toEqual([]);
  });
});
