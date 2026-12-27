/* SPDX-License-Identifier: Apache-2.0 */
import type { QueryResponse } from "@theodolite/core";
import { firstMeasureKey } from "@theodolite/geo";
import { barData } from "./bar";

export interface StatusTile {
  readonly label: string;
  /** null when there is no data to compute the statistic. */
  readonly value: number | null;
}

export interface StatusPanelModel {
  /** The primary measure summarised, or undefined when the response has none. */
  readonly measure: string | undefined;
  /** Headline KPI tiles: geoid count + min / max / mean / median of the measure. */
  readonly tiles: readonly StatusTile[];
  /** The currently-selected geoid's value, when one is selected and present. */
  readonly selected:
    { readonly name: string; readonly value: number } | undefined;
}

function median(sorted: readonly number[]): number | null {
  if (sorted.length === 0) {
    return null;
  }
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2
    : (sorted[mid] as number);
}

/**
 * The model for a STATUS PANEL — a row of headline KPI tiles summarising the
 * primary measure across geoids (count, min, max, mean, median), plus the
 * selected geoid's value when one is picked. The Theodolite standardisation of a
 * big-number status/stat panel (SU↔Theodolite parity #38, Tier-2). Pure +
 * deterministic so it is unit-testable without React.
 *
 * Summarises the FIRST measure (the headline); a future variant could tile per
 * measure, or render one status tile PER geoid for a small result set — the
 * model shape leaves room without a consumer change. Empty/measure-less input
 * yields null-valued tiles (honest "no data", never a fabricated 0).
 */
export function statusPanelModel(
  response: QueryResponse,
  selectedGeoid?: string,
): StatusPanelModel {
  const measure = firstMeasureKey(response);
  const rows = barData(response);
  const values = rows.map((r) => r.value);
  const sorted = [...values].sort((a, b) => a - b);
  const count = values.length;
  const sum = values.reduce((acc, v) => acc + v, 0);
  const tiles: StatusTile[] = [
    { label: "Geoids", value: count },
    { label: "Min", value: count ? (sorted[0] as number) : null },
    { label: "Max", value: count ? (sorted[count - 1] as number) : null },
    { label: "Mean", value: count ? sum / count : null },
    { label: "Median", value: median(sorted) },
  ];
  const selectedRow = selectedGeoid
    ? rows.find((r) => r.geoid === selectedGeoid)
    : undefined;
  return {
    measure,
    tiles,
    selected: selectedRow
      ? { name: selectedRow.name, value: selectedRow.value }
      : undefined,
  };
}
