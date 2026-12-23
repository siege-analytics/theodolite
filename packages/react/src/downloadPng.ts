/* SPDX-License-Identifier: Apache-2.0 */
import type { ECharts } from "echarts";

export function downloadPng(chart: ECharts | null, filename: string): void {
  if (!chart) {
    return;
  }
  const url = chart.getDataURL({
    type: "png",
    pixelRatio: 2,
    backgroundColor: "#ffffff",
  });
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
}
