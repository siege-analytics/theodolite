/* SPDX-License-Identifier: Apache-2.0 */
import { useEffect, useRef } from "react";
import { heatmapModel, heatmapOption } from "@theodolite/charts";
import type { QueryResponse } from "@theodolite/core";
import * as echarts from "echarts";

import { downloadPng } from "./downloadPng";

export function ResultHeatmap({
  response,
  selectedGeoid,
  onSelect,
}: {
  readonly response: QueryResponse;
  readonly selectedGeoid?: string | undefined;
  readonly onSelect: (geoid: string | undefined) => void;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const responseRef = useRef(response);
  const selectedRef = useRef(selectedGeoid);
  const onSelectRef = useRef(onSelect);
  responseRef.current = response;
  selectedRef.current = selectedGeoid;
  onSelectRef.current = onSelect;

  useEffect(() => {
    const el = hostRef.current;
    if (!el) {
      return;
    }
    const chart = echarts.init(el);
    chartRef.current = chart;
    // Click a cell → toggle-select its ROW geoid (shared highlight convention).
    chart.on("click", (event: { dataIndex?: number }) => {
      const index = event.dataIndex;
      if (index === undefined) {
        return;
      }
      const geoid = heatmapModel(responseRef.current).cells[index]?.geoid;
      const current = selectedRef.current;
      onSelectRef.current(geoid === current ? undefined : geoid);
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
    chartRef.current?.setOption(heatmapOption(response, selectedGeoid), true);
  }, [response, selectedGeoid]);

  return (
    <div>
      <p>
        <button
          type="button"
          onClick={() =>
            downloadPng(chartRef.current, "theodolite-heatmap.png")
          }
        >
          Download PNG
        </button>
      </p>
      <div ref={hostRef} className="chart" />
    </div>
  );
}
