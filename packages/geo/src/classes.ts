/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Classed choropleth support: quantile (equal-count) class breaks, half-open
 * class intervals with honest boundary inclusivity, and a dedicated "No data"
 * class.
 *
 * Why this exists: a continuous `min -> max` sequential ramp reads dishonestly
 * for a thematic choropleth -- a value sitting on a visual boundary belongs to
 * no class in particular, and a geography with no value gets painted as if it
 * held the lowest value. Equal-count (quantile) classes partition the data into
 * `k` bands; the first band is closed on both ends `[lo, hi]` and every later
 * band is half-open on the low end `(lo, hi]`, so every value belongs to exactly
 * one band and boundary membership is unambiguous. Geographies with no value are
 * a distinct "No data" class, never folded into a value band. This mirrors the
 * boundary-inclusivity + No-data discipline hardened elsewhere for reporting
 * choropleths.
 *
 * Pure + dependency-free (no d3): the renderer samples a colour ramp per class
 * index; this module only decides the breaks, the class membership, and the
 * honest interval notation.
 */

/** One class band of a classed choropleth legend. */
export interface LegendClass {
  /** Lower boundary value of the band. */
  readonly min: number;
  /** Upper boundary value of the band. */
  readonly max: number;
  /** Does `min` itself fall in this band? ("[" vs "("). True only for the first band. */
  readonly minInclusive: boolean;
  /** Does `max` itself fall in this band? ("]" vs ")"). Always true here. */
  readonly maxInclusive: boolean;
}

/** Indexed read that narrows away `undefined` (noUncheckedIndexedAccess);
 * throws only on a genuinely out-of-range index, which the callers never pass. */
function at(values: readonly number[], index: number): number {
  const v = values[index];
  if (v === undefined) {
    throw new RangeError(`index ${index} out of range`);
  }
  return v;
}

/** Linear-interpolation quantile of an already-sorted, non-empty array. */
function quantileSorted(sorted: readonly number[], q: number): number {
  if (sorted.length === 1) {
    return at(sorted, 0);
  }
  const h = (sorted.length - 1) * q;
  const lo = Math.floor(h);
  const hi = Math.ceil(h);
  const loValue = at(sorted, lo);
  if (lo === hi) {
    return loValue;
  }
  return loValue + (h - lo) * (at(sorted, hi) - loValue);
}

/**
 * Equal-count (quantile) class boundaries for up to `count` classes: a sorted
 * array of boundary values `[b0 .. bk]` where `b0` is the min and `bk` is the
 * max, so `k` boundaries describe `k - 1` classes.
 *
 * Non-finite values are dropped. Consecutive equal boundaries (data ties / a
 * skewed distribution) are collapsed, so a degenerate distribution yields fewer
 * NON-EMPTY classes rather than stranded `(x, x]` rows. Returns `[]` for no
 * finite values and `[v]` for a single distinct value.
 */
export function quantileBreaks(
  values: Iterable<number>,
  count: number,
): number[] {
  const sorted = [...values]
    .filter((v) => Number.isFinite(v))
    .sort((a, b) => a - b);
  if (sorted.length === 0) {
    return [];
  }
  const n = Math.max(1, Math.floor(count));
  const boundaries: number[] = [];
  for (let i = 0; i <= n; i++) {
    boundaries.push(quantileSorted(sorted, i / n));
  }
  const deduped: number[] = [];
  for (const b of boundaries) {
    if (deduped.length === 0 || b !== deduped[deduped.length - 1]) {
      deduped.push(b);
    }
  }
  return deduped;
}

/**
 * Equal-INTERVAL class boundaries for up to `count` classes: the value range
 * `[min, max]` split into `count` equal-WIDTH bands (`min + (max-min)*i/count`),
 * so the breaks reflect the data's SPREAD rather than its rank order. Same output
 * contract as {@link quantileBreaks} — a sorted `[b0 .. bk]` boundary array where
 * `b0=min`, `bk=max`, finite-only, consecutive equal boundaries collapsed (so a
 * degenerate all-equal distribution yields `[v]`, a single point class). Returns
 * `[]` for no finite values.
 *
 * Quantile asks "which rank band?" (equal COUNT per class); equal-interval asks
 * "which slice of the range?" (equal WIDTH per class) — a few wide-valued
 * geographies can leave middle bands empty, which is honest about the spread.
 */
export function equalIntervalBreaks(
  values: Iterable<number>,
  count: number,
): number[] {
  const finite = [...values].filter((v) => Number.isFinite(v));
  if (finite.length === 0) {
    return [];
  }
  const min = Math.min(...finite);
  const max = Math.max(...finite);
  if (min === max) {
    return [min];
  }
  const n = Math.max(1, Math.floor(count));
  const boundaries: number[] = [];
  for (let i = 0; i <= n; i++) {
    boundaries.push(min + ((max - min) * i) / n);
  }
  const deduped: number[] = [];
  for (const b of boundaries) {
    if (deduped.length === 0 || b !== deduped[deduped.length - 1]) {
      deduped.push(b);
    }
  }
  return deduped;
}

/** Classification method for a sequential choropleth (#4206 v3 breaks control). */
export type BreaksMethod = "quantile" | "equalInterval";

/** All supported {@link BreaksMethod}s, in menu order (quantile = the default). */
export const BREAKS_METHODS: readonly BreaksMethod[] = [
  "quantile",
  "equalInterval",
];

/**
 * Dispatch to the chosen classification: `quantile` (equal-count, the long-standing
 * default) or `equalInterval` (equal-width). Both return the same boundary-array
 * contract, so the legend + paint are method-agnostic downstream.
 */
export function breaksFor(
  method: BreaksMethod,
  values: Iterable<number>,
  count: number,
): number[] {
  return method === "equalInterval"
    ? equalIntervalBreaks(values, count)
    : quantileBreaks(values, count);
}

/**
 * Build legend classes from sorted boundaries. `k` boundaries -> `k - 1` classes,
 * first closed `[b0, b1]`, every later class half-open `(bi, b{i+1}]`. A single
 * boundary (all values equal) yields one closed point class `[v, v]`. Fewer than
 * one boundary yields `[]` (caller shows "no numeric values").
 */
export function legendClasses(boundaries: readonly number[]): LegendClass[] {
  if (boundaries.length === 1) {
    const only = at(boundaries, 0);
    return [{ min: only, max: only, minInclusive: true, maxInclusive: true }];
  }
  const out: LegendClass[] = [];
  for (let i = 0; i + 1 < boundaries.length; i++) {
    out.push({
      min: at(boundaries, i),
      max: at(boundaries, i + 1),
      minInclusive: i === 0,
      maxInclusive: true,
    });
  }
  return out;
}

/**
 * Index (0-based) of the class a value falls into, matching `legendClasses`'
 * half-open rule: class 0 is `[b0, b1]`, class `i > 0` is `(bi, b{i+1}]`. Returns
 * `-1` for a non-finite value or one outside `[min, max]` -- the renderer paints
 * those as the dedicated "No data" class, never as a value band. A single
 * boundary (all values equal) puts every finite value in class 0.
 */
export function classIndexOf(
  value: number,
  boundaries: readonly number[],
): number {
  if (!Number.isFinite(value) || boundaries.length === 0) {
    return -1;
  }
  if (boundaries.length === 1) {
    return value === at(boundaries, 0) ? 0 : -1;
  }
  const min = at(boundaries, 0);
  const max = at(boundaries, boundaries.length - 1);
  if (value < min || value > max) {
    return -1;
  }
  for (let i = 0; i + 1 < boundaries.length; i++) {
    const lo = at(boundaries, i);
    const lowOk = i === 0 ? value >= lo : value > lo;
    if (lowOk && value <= at(boundaries, i + 1)) {
      return i;
    }
  }
  return -1;
}

/**
 * Honest interval notation for a class, e.g. `[42,106 – 84,617]` (first band) or
 * `(84,617 – 93,958]` (later band). `format` renders each boundary number so the
 * caller controls locale / money formatting; the en-dash separator is fixed.
 */
export function formatClassInterval(
  cls: LegendClass,
  format: (n: number) => string = (n) => String(n),
): string {
  const open = cls.minInclusive ? "[" : "(";
  const close = cls.maxInclusive ? "]" : ")";
  return `${open}${format(cls.min)} – ${format(cls.max)}${close}`;
}
