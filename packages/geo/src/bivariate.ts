/* SPDX-License-Identifier: Apache-2.0 */
import type { QueryResponse } from "@theodolite/core";
import { classIndexOf, quantileBreaks } from "./classes";
import { valuesByGeoid } from "./join";

/**
 * BIVARIATE choropleth colour model (SU↔Theodolite viz parity #38, Tier-3): two
 * measures classed independently into {@link BIVARIATE_CLASS_COUNT} quantile
 * classes, their (i, j) pair mapped to a cell of a fixed 3×3 colour matrix. The
 * pure class/colour math lives here in the framework-free `geo` package (next to
 * `quantileBreaks`/`classIndexOf`), so the React/OL layer only joins + paints.
 *
 * A geoid is coloured ONLY when BOTH measures are present-numeric for it — a
 * bivariate class is undefined if either axis is missing, so such a geoid is
 * no-data (never a fabricated corner), matching the single-measure honesty
 * contract.
 */
export const BIVARIATE_CLASS_COUNT = 3;

/**
 * 3×3 palette indexed `[j][i]` — j = measure-2 class (rows, low→high), i =
 * measure-1 class (cols, low→high). Low/low is pale; the high/high corner is the
 * darkest blend. A perceptually-ordered two-hue scheme (teal × rose → dark),
 * brand-agnostic (theodolite ships no brand palette), mirroring the common
 * Stevens bivariate scheme.
 */
export const BIVARIATE_PALETTE: readonly (readonly string[])[] = [
  ["#e8e8e8", "#b8d6be", "#73ae80"], // measure-2 low
  ["#b5c0da", "#90b2b3", "#5a9178"], // measure-2 mid
  ["#6c83b5", "#567994", "#2a5a5b"], // measure-2 high
];

/** No-data colour (shared with the single-measure choropleth contract). */
export const BIVARIATE_NO_DATA_COLOR = "rgba(148, 163, 184, 0.5)";

export interface BivariateClass {
  /** measure-1 class index (column), 0..BIVARIATE_CLASS_COUNT-1. */
  readonly i: number;
  /** measure-2 class index (row), 0..BIVARIATE_CLASS_COUNT-1. */
  readonly j: number;
  /** the matrix colour for (i, j). */
  readonly color: string;
}

function clampIdx(n: number): number {
  if (n < 0) return 0;
  if (n > BIVARIATE_CLASS_COUNT - 1) return BIVARIATE_CLASS_COUNT - 1;
  return n;
}

/** The palette colour for a clamped (i, j) class pair. */
export function bivariateColor(i: number, j: number): string {
  return BIVARIATE_PALETTE[clampIdx(j)]![clampIdx(i)]!;
}

/**
 * geoid → {i, j, color} for the two measures, each classed into
 * BIVARIATE_CLASS_COUNT quantile classes over its OWN value distribution. Only
 * geoids with a numeric value for BOTH measures get an entry (honest-empty).
 */
export function bivariateByGeoid(
  response: QueryResponse,
  measure1: string,
  measure2: string,
): Map<string, BivariateClass> {
  const v1 = valuesByGeoid(response, measure1);
  const v2 = valuesByGeoid(response, measure2);
  const breaks1 = quantileBreaks(v1.values(), BIVARIATE_CLASS_COUNT);
  const breaks2 = quantileBreaks(v2.values(), BIVARIATE_CLASS_COUNT);
  const out = new Map<string, BivariateClass>();
  for (const [geoid, a] of v1) {
    const b = v2.get(geoid);
    if (b === undefined) {
      continue; // missing the 2nd measure → no bivariate class (no-data)
    }
    const i = clampIdx(classIndexOf(a, breaks1));
    const j = clampIdx(classIndexOf(b, breaks2));
    out.set(geoid, { i, j, color: bivariateColor(i, j) });
  }
  return out;
}
