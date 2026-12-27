/* SPDX-License-Identifier: Apache-2.0 */
import type { QueryResponse } from "@theodolite/core";
import { barData } from "./bar";

export interface HistogramBin {
  readonly lo: number;
  readonly hi: number;
  readonly count: number;
}

/**
 * Bin numeric values into `binCount` equal-width buckets over [min, max].
 * Pure + deterministic so it is unit-testable without echarts. Edge cases:
 * empty input → no bins; all-equal values → a single degenerate bin; the max
 * value falls in the LAST bin (right-closed top edge) rather than spilling into
 * a phantom extra bucket.
 */
export function histogramBins(
  values: readonly number[],
  binCount = 10,
): HistogramBin[] {
  if (values.length === 0) {
    return [];
  }
  let min = values[0] as number;
  let max = values[0] as number;
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (min === max) {
    return [{ lo: min, hi: max, count: values.length }];
  }
  const n = Math.max(1, Math.min(binCount, values.length));
  const width = (max - min) / n;
  const bins: HistogramBin[] = Array.from({ length: n }, (_, i) => ({
    lo: min + i * width,
    hi: min + (i + 1) * width,
    count: 0,
  }));
  const counts = bins.map(() => 0);
  for (const v of values) {
    let idx = Math.floor((v - min) / width);
    if (idx >= n) idx = n - 1; // the max value closes into the top bin
    if (idx < 0) idx = 0;
    counts[idx] = (counts[idx] as number) + 1;
  }
  return bins.map((b, i) => ({ ...b, count: counts[i] as number }));
}

/**
 * A DISTRIBUTION histogram — how the measure is spread ACROSS geoids (counties/
 * tracts), binned into equal-width buckets, unlike bar/pie which draw one mark
 * per geoid. The Theodolite standardisation of a distribution view
 * (SU↔Theodolite parity #38, Tier-2). When `selectedGeoid` is set, the bin that
 * CONTAINS that geoid's value is highlighted and the rest dimmed (the shared
 * highlight convention, mapped to the bin a selection falls in — a histogram
 * bar is a bucket, not a single geoid, so clicking it selects nothing).
 */
export function histogramOption(
  response: QueryResponse,
  selectedGeoid?: string,
): Record<string, unknown> {
  const rows = barData(response);
  const bins = histogramBins(rows.map((r) => r.value));
  const selectedValue = selectedGeoid
    ? rows.find((r) => r.geoid === selectedGeoid)?.value
    : undefined;
  const selectedBin =
    selectedValue === undefined
      ? -1
      : bins.findIndex(
          (b, i) =>
            selectedValue >= b.lo &&
            (i === bins.length - 1
              ? selectedValue <= b.hi
              : selectedValue < b.hi),
        );
  const fmt = (x: number) =>
    Math.abs(x) >= 1000
      ? Math.round(x).toLocaleString()
      : `${Math.round(x * 100) / 100}`;
  return {
    tooltip: { trigger: "axis", confine: true },
    grid: { left: 48, right: 16, top: 24, bottom: 48 },
    xAxis: {
      type: "category",
      name: "value",
      axisLabel: { rotate: 45, hideOverlap: true },
      data: bins.map((b) => `${fmt(b.lo)}–${fmt(b.hi)}`),
    },
    yAxis: { type: "value", name: "count" },
    series: [
      {
        type: "bar",
        barCategoryGap: "2%",
        data: bins.map((b, i) => ({
          value: b.count,
          itemStyle: {
            opacity: selectedBin >= 0 && i !== selectedBin ? 0.35 : 1,
          },
        })),
      },
    ],
  };
}
