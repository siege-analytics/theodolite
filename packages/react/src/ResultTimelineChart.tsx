/* SPDX-License-Identifier: Apache-2.0 */
import { useEffect, useRef } from "react";
import { timelineData, timelineOption } from "@theodolite/charts";
import type { TemporalWindowResponse } from "@theodolite/core";
import * as echarts from "echarts";
import { downloadPng } from "./downloadPng";

/**
 * Renders a `TemporalWindowResponse` --
 * NOT a `QueryResponse`, unlike every other Result*Chart in this directory.
 * Same ECharts lifecycle as `ResultLineChart.tsx` (init/resize/dispose,
 * click -> onSelect, PNG download); only the data shape and click-to-
 * fec_id mapping differ.
 */
export function ResultTimelineChart({
  response,
  selectedKey,
  onSelect,
}: {
  readonly response: TemporalWindowResponse;
  readonly selectedKey?: string | undefined;
  readonly onSelect: (key: string | undefined) => void;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const responseRef = useRef(response);
  const selectedRef = useRef(selectedKey);
  const onSelectRef = useRef(onSelect);
  responseRef.current = response;
  selectedRef.current = selectedKey;
  onSelectRef.current = onSelect;

  useEffect(() => {
    const el = hostRef.current;
    if (!el) {
      return;
    }
    const chart = echarts.init(el);
    chartRef.current = chart;
    chart.on("click", (event: { dataIndex?: number }) => {
      const data = timelineData(responseRef.current);
      const index = event.dataIndex;
      if (index === undefined) {
        return;
      }
      const fecId = data[index]?.fecId;
      const current = selectedRef.current;
      onSelectRef.current(fecId === current ? undefined : fecId);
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
    chartRef.current?.setOption(timelineOption(response, selectedKey), true);
  }, [response, selectedKey]);

  return (
    <div>
      <p>
        <button
          type="button"
          onClick={() =>
            downloadPng(chartRef.current, "theodolite-timeline.png")
          }
        >
          Download PNG
        </button>
      </p>
      <div ref={hostRef} className="chart" />
    </div>
  );
}
