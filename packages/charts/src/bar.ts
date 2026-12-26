/* SPDX-License-Identifier: Apache-2.0 */
import type { QueryResponse } from "@theodolite/core";
import { firstMeasureKey } from "@theodolite/geo";

export interface BarDatum {
  readonly geoid: string;
  readonly name: string;
  readonly value: number;
}

export function barData(response: QueryResponse): readonly BarDatum[] {
  const measure = firstMeasureKey(response);
  if (!measure) {
    return [];
  }
  const rows: BarDatum[] = [];
  for (const row of response.rows) {
    const geoid = row["geoid"];
    const name = row["name"];
    const value = row[measure];
    if (typeof geoid === "string" && typeof value === "number") {
      rows.push({
        geoid,
        name: typeof name === "string" ? name : geoid,
        value,
      });
    }
  }
  return rows;
}

export function barOption(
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
        type: "bar",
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
