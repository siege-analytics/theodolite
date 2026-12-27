/* SPDX-License-Identifier: Apache-2.0 */
import { useEffect, useRef } from "react";
import { barData, waveTrendOption } from "@theodolite/charts";
import type { QueryResponse } from "@theodolite/core";
import * as echarts from "echarts";
import { downloadPng } from "./downloadPng";

export function ResultWaveTrend({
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
    chart.on("click", (event: { dataIndex?: number }) => {
      const data = barData(responseRef.current);
      const index = event.dataIndex;
      if (index === undefined) {
        return;
      }
      const geoid = data[index]?.geoid;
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
    chartRef.current?.setOption(waveTrendOption(response, selectedGeoid), true);
  }, [response, selectedGeoid]);

  return (
    <div>
      <p>
        <button
          type="button"
          onClick={() =>
            downloadPng(chartRef.current, "theodolite-wave-trend.png")
          }
        >
          Download PNG
        </button>
      </p>
      <div ref={hostRef} className="chart" />
    </div>
  );
}
