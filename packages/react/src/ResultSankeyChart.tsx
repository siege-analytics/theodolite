/* SPDX-License-Identifier: Apache-2.0 */
import { useEffect, useRef } from "react";
import {
  sankeyOption,
  type SankeyLink,
  type SankeyNode,
} from "@theodolite/charts";
import * as echarts from "echarts";
import type { ECElementEvent } from "echarts";
import { downloadPng } from "./downloadPng";

/**
 * Renders a two-sided Sankey flow (nodes/links, not a QueryResponse --
 * see packages/charts/src/sankey.ts). Live data binding to
 * `/agents/{id}/beneficiaries` is out of scope for this panel kind;
 * callers pass fixture or future adapter-derived nodes/links directly.
 *
 * Selection is wired by node id, mirroring the `onSelect(id | undefined)`
 * contract every other Result*Chart uses for `selectedGeoid` -- but a
 * SankeyNode's `id` is not guaranteed to be a geoid (source/target sides
 * are committee/recipient categories in v1).
 * Only node clicks are wired to selection; edge clicks are not, since an
 * edge has no single node id to select.
 */
export function ResultSankeyChart({
  nodes,
  links,
  selectedGeoid,
  onSelect,
}: {
  readonly nodes: readonly SankeyNode[];
  readonly links: readonly SankeyLink[];
  readonly selectedGeoid?: string | undefined;
  readonly onSelect: (geoid: string | undefined) => void;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const nodesRef = useRef(nodes);
  const selectedRef = useRef(selectedGeoid);
  const onSelectRef = useRef(onSelect);
  nodesRef.current = nodes;
  selectedRef.current = selectedGeoid;
  onSelectRef.current = onSelect;

  useEffect(() => {
    const el = hostRef.current;
    if (!el) {
      return;
    }
    const chart = echarts.init(el);
    chartRef.current = chart;
    chart.on("click", (event: ECElementEvent) => {
      if (event.dataType !== "node") {
        return;
      }
      const data = event.data as { name?: string } | undefined;
      const name = data?.name;
      if (name === undefined) {
        return;
      }
      const node = nodesRef.current.find((n) => n.name === name);
      if (!node) {
        return;
      }
      const current = selectedRef.current;
      onSelectRef.current(node.id === current ? undefined : node.id);
    });
    const onResize = () => {
      chart.resize();
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    chartRef.current?.setOption(sankeyOption(nodes, links), true);
  }, [nodes, links]);

  return (
    <div>
      <p>
        <button
          type="button"
          onClick={() => downloadPng(chartRef.current, "theodolite-sankey.png")}
        >
          Download PNG
        </button>
      </p>
      <div ref={hostRef} className="chart" />
    </div>
  );
}
