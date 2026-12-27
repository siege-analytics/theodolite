/* SPDX-License-Identifier: Apache-2.0 */
import type { QueryResponse } from "@theodolite/core";
import { firstMeasureKey } from "@theodolite/geo";
import { barData } from "./bar";

/**
 * A Cleveland DOT PLOT — one dot per geoid at its measure value, on a category
 * (name) axis. A cleaner read than a bar chart when comparing many categories
 * (less ink, no bar-length distortion). The Theodolite standardisation of a
 * ranked-comparison view (SU↔Theodolite parity #38, Tier-2). Rows are drawn in
 * the response's order (the query's `order` already ranks them), so the series
 * `dataIndex` maps back to `barData(response)[i].geoid` — the dot is a single
 * geoid, so a click selects it (shared highlight/selection convention). A
 * top-at-top reading uses an inverse category axis.
 */
export function dotPlotOption(
  response: QueryResponse,
  selectedGeoid?: string,
): Record<string, unknown> {
  const data = barData(response);
  const measure = firstMeasureKey(response) ?? "value";
  return {
    tooltip: { trigger: "item", confine: true },
    grid: { left: 140, right: 24, top: 16, bottom: 36 },
    xAxis: { type: "value", name: measure },
    yAxis: {
      type: "category",
      inverse: true,
      data: data.map((item) => item.name),
    },
    series: [
      {
        type: "scatter",
        symbolSize: 10,
        data: data.map((item, index) => ({
          // [value on the x (value) axis, index on the y (category) axis].
          value: [item.value, index],
          itemStyle: {
            opacity: selectedGeoid && item.geoid !== selectedGeoid ? 0.35 : 1,
          },
        })),
      },
    ],
  };
}
