/* SPDX-License-Identifier: Apache-2.0 */
import type { QueryResponse } from "@theodolite/core";
import { firstMeasureKey } from "@theodolite/geo";
import { barData } from "./bar";

export function lineOption(
  response: QueryResponse,
  selectedGeoid?: string,
): Record<string, unknown> {
  const data = barData(response);
  const measure = firstMeasureKey(response) ?? "value";
  return {
    tooltip: { trigger: "axis" },
    grid: { left: 48, right: 16, top: 24, bottom: 32 },
    xAxis: {
      type: "category",
      data: data.map((item) => item.name),
    },
    yAxis: { type: "value", name: measure },
    series: [
      {
        type: "line",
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
