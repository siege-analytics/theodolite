/* SPDX-License-Identifier: Apache-2.0 */
import { useEffect, useRef } from "react";
import { barData, sparklineOption } from "@theodolite/charts";
import type { QueryResponse } from "@theodolite/core";
import * as echarts from "echarts";

/**
 * A compact inline trend sparkline (SU↔Theodolite parity #38, Tier-1). Renders
 * the chrome-free `sparklineOption`. Clicking a point selects its geoid (shared
 * highlight convention with the other result charts) when `onSelect` is wired;
 * there is deliberately no axis chrome or PNG export — a sparkline is glanced
 * at, not studied.
 */
export function ResultSparkline({
  response,
  selectedGeoid,
  onSelect,
}: {
  readonly response: QueryResponse;
  readonly selectedGeoid?: string | undefined;
  readonly onSelect?: ((geoid: string | undefined) => void) | undefined;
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
      const select = onSelectRef.current;
      if (!select) {
        return;
      }
      const data = barData(responseRef.current);
      const index = event.dataIndex;
      if (index === undefined) {
        return;
      }
      const geoid = data[index]?.geoid;
      const current = selectedRef.current;
      select(geoid === current ? undefined : geoid);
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
    chartRef.current?.setOption(sparklineOption(response, selectedGeoid), true);
  }, [response, selectedGeoid]);

  return <div ref={hostRef} className="sparkline" />;
}
