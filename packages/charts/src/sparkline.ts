/* SPDX-License-Identifier: Apache-2.0 */
import type { QueryResponse } from "@theodolite/core";
import { barData } from "./bar";

/**
 * A COMPACT, chrome-free trend line — axes, grid, labels and symbols all
 * suppressed, a thin smoothed line with a faint area fill — meant to be glanced
 * at inline (a KPI row, a table cell), not studied. This is the Theodolite
 * standardisation of the hand-rolled inline revenue sparkline StoreMinder draws
 * today (SU↔Theodolite parity #38, Tier-1). Shares `barData`'s name/value/geoid
 * extraction with the other result charts, and the same `selectedGeoid`
 * dimming convention, so a sparkline embedded beside a choropleth highlights
 * consistently.
 */
export function sparklineOption(
  response: QueryResponse,
  selectedGeoid?: string,
): Record<string, unknown> {
  const data = barData(response);
  return {
    // Tooltip is the only affordance kept — a sparkline has no axes to read off.
    tooltip: { trigger: "axis", confine: true },
    grid: { left: 2, right: 2, top: 2, bottom: 2 },
    xAxis: {
      type: "category",
      show: false,
      boundaryGap: false,
      data: data.map((item) => item.name),
    },
    yAxis: { type: "value", show: false, scale: true },
    series: [
      {
        type: "line",
        smooth: true,
        showSymbol: false,
        lineStyle: { width: 1.5 },
        areaStyle: { opacity: 0.15 },
        data: data.map((item) => ({
          value: item.value,
          itemStyle: {
            opacity: selectedGeoid && item.geoid !== selectedGeoid ? 0.35 : 1,
          },
        })),
      },
    ],
  };
}
