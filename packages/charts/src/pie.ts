/* SPDX-License-Identifier: Apache-2.0 */
import type { QueryResponse } from "@theodolite/core";
import { barData } from "./bar";

/**
 * A proportional PIE/donut — each geoid's share of the measure total, encoded by
 * ANGLE (unlike the rose, which holds the angle equal and encodes by AREA). The
 * Theodolite standardisation of a simple part-to-whole composition view
 * (SU↔Theodolite parity #38, Tier-2). Shares `barData`'s name/value/geoid
 * extraction and the `selectedGeoid` dimming convention with the other result
 * charts, so a pie beside a choropleth highlights the same selection.
 *
 * Donut (inner radius > 0) by default: a hole reads a part-to-whole split more
 * honestly than a full pie and leaves room for a centre total later. A
 * scrollable legend keeps many slices legible.
 */
export function pieOption(
  response: QueryResponse,
  selectedGeoid?: string,
): Record<string, unknown> {
  const data = barData(response);
  return {
    tooltip: { trigger: "item", confine: true },
    legend: { type: "scroll", bottom: 0 },
    series: [
      {
        type: "pie",
        // Donut, NOT a nightingale rose — angle encodes the share.
        radius: ["40%", "70%"],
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
