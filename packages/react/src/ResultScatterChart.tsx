/* SPDX-License-Identifier: Apache-2.0 */
import { useEffect, useRef } from "react";
import { scatterData, scatterOption } from "@theodolite/charts";
import type { QueryResponse } from "@theodolite/core";
import * as echarts from "echarts";
import { downloadPng } from "./downloadPng";

export function ResultScatterChart({
  response,
  selectedGeoid,
  onSelect,
  xKey,
  yKey,
}: {
  readonly response: QueryResponse;
  readonly selectedGeoid?: string | undefined;
  readonly onSelect: (geoid: string | undefined) => void;
  readonly xKey?: string | undefined;
  readonly yKey?: string | undefined;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const responseRef = useRef(response);
  const selectedRef = useRef(selectedGeoid);
  const onSelectRef = useRef(onSelect);
  const xKeyRef = useRef(xKey);
  const yKeyRef = useRef(yKey);
  responseRef.current = response;
  selectedRef.current = selectedGeoid;
  onSelectRef.current = onSelect;
  xKeyRef.current = xKey;
  yKeyRef.current = yKey;

  useEffect(() => {
    const el = hostRef.current;
    if (!el) {
      return;
    }
    const chart = echarts.init(el);
    chartRef.current = chart;
    chart.on("click", (event: { dataIndex?: number }) => {
      const data = scatterData(
        responseRef.current,
        xKeyRef.current,
        yKeyRef.current,
      );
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
    chartRef.current?.setOption(
      scatterOption(response, selectedGeoid, xKey, yKey),
      true,
    );
  }, [response, selectedGeoid, xKey, yKey]);

  return (
    <div>
      <p>
        <button
          type="button"
          onClick={() =>
            downloadPng(chartRef.current, "theodolite-scatter.png")
          }
        >
          Download PNG
        </button>
      </p>
      <div ref={hostRef} className="chart" />
    </div>
  );
}
