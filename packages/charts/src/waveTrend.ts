/* SPDX-License-Identifier: Apache-2.0 */
import type { QueryResponse } from "@theodolite/core";
import { firstMeasureKey } from "@theodolite/geo";
import { barData } from "./bar";

/**
 * A WAVE TREND — a prominent, smoothed, area-filled "wave" of the measure across
 * the geoids in response order (the query's `order` ranks them), showing the
 * SHAPE of the ranked distribution at a glance. The Theodolite standardisation
 * of a filled-trend view (SU↔Theodolite parity #38, Tier-2).
 *
 * This is the NON-TEMPORAL reading of "wave-trend": the adapter serves a single
 * vintage (no time series), so the wave runs across the ranked geoids, not over
 * time. A genuinely TEMPORAL wave (values over time) is the deferred Deliverable
 * B (tube/temporal viz) and needs adapter temporal support first — out of scope
 * here. Distinct from the `sparkline` (a chrome-less inline glance): the
 * wave-trend keeps a value axis + measure label and a bolder gradient fill, so
 * it reads as a standalone panel. `selectedGeoid` dims the non-selected points
 * (shared highlight convention); a point is one geoid, so a click selects it.
 */
export function waveTrendOption(
  response: QueryResponse,
  selectedGeoid?: string,
): Record<string, unknown> {
  const data = barData(response);
  const measure = firstMeasureKey(response) ?? "value";
  return {
    tooltip: { trigger: "axis", confine: true },
    grid: { left: 48, right: 16, top: 24, bottom: 24 },
    xAxis: {
      type: "category",
      // The x is the RANKED GEOIDS, not time — labelled so the wave is never
      // misread as a values-over-time trend (honesty condition, #38 Tier-2).
      name: "geoids (ranked)",
      nameLocation: "middle",
      nameGap: 8,
      boundaryGap: false,
      axisLabel: { show: false },
      data: data.map((item) => item.name),
    },
    yAxis: { type: "value", name: measure, scale: true },
    series: [
      {
        type: "line",
        smooth: true,
        showSymbol: false,
        lineStyle: { width: 2 },
        areaStyle: { opacity: 0.5 },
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
