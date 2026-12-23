/* SPDX-License-Identifier: Apache-2.0 */
import type { QueryResponse } from "@theodolite/core";
import { barData } from "./bar";

export function roseOption(
  response: QueryResponse,
  selectedGeoid?: string,
): Record<string, unknown> {
  const data = barData(response);
  return {
    tooltip: { trigger: "item" },
    series: [
      {
        type: "pie",
        roseType: "area",
        radius: ["12%", "72%"],
        data: data.map((item) => ({
          name: item.name,
          value: item.value,
          itemStyle: {
            opacity: selectedGeoid && item.geoid !== selectedGeoid ? 0.35 : 1,
          },
        })),
      },
    ],
  };
}
