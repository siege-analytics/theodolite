/* SPDX-License-Identifier: Apache-2.0 */
import type { QueryResponse } from "@theodolite/core";
import { measureKeys } from "@theodolite/geo";

export interface ScatterDatum {
  readonly geoid: string;
  readonly name: string;
  readonly x: number;
  readonly y: number;
}

function resolvedKeys(
  response: QueryResponse,
  xKey?: string,
  yKey?: string,
): { readonly x: string; readonly y: string } | undefined {
  const keys = measureKeys(response);
  const x = xKey !== undefined && keys.includes(xKey) ? xKey : keys[0];
  const y = yKey !== undefined && keys.includes(yKey) ? yKey : keys[1];
  if (x === undefined || y === undefined) {
    return undefined;
  }
  return { x, y };
}

export function scatterData(
  response: QueryResponse,
  xKey?: string,
  yKey?: string,
): readonly ScatterDatum[] {
  const keys = resolvedKeys(response, xKey, yKey);
  if (!keys) {
    return [];
  }
  const rows: ScatterDatum[] = [];
  for (const row of response.rows) {
    const geoid = row["geoid"];
    const name = row["name"];
    const x = row[keys.x];
    const y = row[keys.y];
    if (
      typeof geoid === "string" &&
      typeof x === "number" &&
      typeof y === "number"
    ) {
      rows.push({
        geoid,
        name: typeof name === "string" ? name : geoid,
        x,
        y,
      });
    }
  }
  return rows;
}

export function scatterOption(
  response: QueryResponse,
  selectedGeoid?: string,
  xKey?: string,
  yKey?: string,
): Record<string, unknown> {
  const data = scatterData(response, xKey, yKey);
  const keys = resolvedKeys(response, xKey, yKey);
  return {
    tooltip: { trigger: "item" },
    xAxis: { type: "value", name: keys?.x ?? "x" },
    yAxis: { type: "value", name: keys?.y ?? "y" },
    series: [
      {
        type: "scatter",
        data: data.map((item) => ({
          name: item.name,
          value: [item.x, item.y],
          itemStyle: {
            opacity: selectedGeoid && item.geoid !== selectedGeoid ? 0.35 : 1,
          },
        })),
      },
    ],
  };
}
