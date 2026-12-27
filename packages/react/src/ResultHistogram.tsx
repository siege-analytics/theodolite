/* SPDX-License-Identifier: Apache-2.0 */
import { useEffect, useRef } from "react";
import { histogramOption } from "@theodolite/charts";
import type { QueryResponse } from "@theodolite/core";
import * as echarts from "echarts";
import { downloadPng } from "./downloadPng";

/**
 * Distribution histogram of the measure across geoids. `selectedGeoid` highlights
 * the bin its value falls in (shared highlight convention); there is NO
 * click->select — a histogram bar is a value BUCKET, not a single geoid, so it
 * cannot resolve to one. `onSelect` is accepted for PanelTile interface parity
 * and intentionally not wired to a chart click.
 */
export function ResultHistogram({
  response,
  selectedGeoid,
}: {
  readonly response: QueryResponse;
  readonly selectedGeoid?: string | undefined;
  readonly onSelect?: (geoid: string | undefined) => void;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) {
      return;
    }
    const chart = echarts.init(el);
    chartRef.current = chart;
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
    chartRef.current?.setOption(histogramOption(response, selectedGeoid), true);
  }, [response, selectedGeoid]);

  return (
    <div>
      <p>
        <button
          type="button"
          onClick={() =>
            downloadPng(chartRef.current, "theodolite-histogram.png")
          }
        >
          Download PNG
        </button>
      </p>
      <div ref={hostRef} className="chart" />
    </div>
  );
}
