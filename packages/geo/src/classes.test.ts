/* SPDX-License-Identifier: Apache-2.0 */
import { describe, expect, it } from "vitest";

import {
  breaksFor,
  classIndexOf,
  equalIntervalBreaks,
  formatClassInterval,
  legendClasses,
  quantileBreaks,
  type LegendClass,
} from "./classes";

describe("quantileBreaks", () => {
  it("returns count+1 equal-count boundaries spanning min..max", () => {
    expect(quantileBreaks([1, 2, 3, 4, 5], 4)).toEqual([1, 2, 3, 4, 5]);
  });

  it("drops non-finite values", () => {
    expect(quantileBreaks([1, NaN, 3, Infinity, 5], 2)).toEqual([1, 3, 5]);
  });

  it("collapses tied boundaries so there are no empty classes", () => {
    // Heavily skewed: most mass at 5, one high outlier. Quantiles repeat 5 and
    // must dedupe rather than emit stranded (5,5] rows.
    const breaks = quantileBreaks([5, 5, 5, 5, 100], 4);
    expect(breaks[0]).toBe(5);
    expect(breaks[breaks.length - 1]).toBe(100);
    expect(new Set(breaks).size).toBe(breaks.length); // strictly increasing
  });

  it("returns a single boundary when every value is equal", () => {
    expect(quantileBreaks([7, 7, 7], 4)).toEqual([7]);
  });

  it("returns [] for no finite values", () => {
    expect(quantileBreaks([], 5)).toEqual([]);
    expect(quantileBreaks([NaN, Infinity], 5)).toEqual([]);
  });
});

describe("legendClasses", () => {
  it("makes the first class closed and every later class half-open on the low end", () => {
    const classes = legendClasses([1, 2, 3, 4, 5]);
    expect(classes).toHaveLength(4);
    expect(classes[0]).toEqual<LegendClass>({
      min: 1,
      max: 2,
      minInclusive: true,
      maxInclusive: true,
    });
    for (const cls of classes.slice(1)) {
      expect(cls.minInclusive).toBe(false);
      expect(cls.maxInclusive).toBe(true);
    }
  });

  it("yields one closed point class when all values are equal", () => {
    expect(legendClasses([7])).toEqual<LegendClass[]>([
      { min: 7, max: 7, minInclusive: true, maxInclusive: true },
    ]);
  });

  it("yields no classes when there are no boundaries", () => {
    expect(legendClasses([])).toEqual([]);
  });
});

describe("classIndexOf", () => {
  const b = [1, 2, 3, 4, 5];

  it("puts a boundary value in the lower (upper-inclusive) class", () => {
    expect(classIndexOf(2, b)).toBe(0); // class 0 is [1, 2]
    expect(classIndexOf(3, b)).toBe(1); // class 1 is (2, 3]
  });

  it("includes the global min in class 0 and the global max in the last class", () => {
    expect(classIndexOf(1, b)).toBe(0);
    expect(classIndexOf(5, b)).toBe(3);
  });

  it("puts a value just above a boundary in the next class", () => {
    expect(classIndexOf(2.0001, b)).toBe(1);
  });

  it("returns -1 (No data) for non-finite or out-of-range values", () => {
    expect(classIndexOf(NaN, b)).toBe(-1);
    expect(classIndexOf(0, b)).toBe(-1);
    expect(classIndexOf(6, b)).toBe(-1);
  });

  it("maps every finite value to class 0 when all values are equal", () => {
    expect(classIndexOf(7, [7])).toBe(0);
    expect(classIndexOf(8, [7])).toBe(-1);
  });

  it("assigns each upper boundary to a distinct class with no overlap at the seams", () => {
    // Each interior/upper boundary lands in exactly one (its own) class.
    expect([2, 3, 4, 5].map((v) => classIndexOf(v, b))).toEqual([0, 1, 2, 3]);
  });
});

describe("formatClassInterval", () => {
  it("renders closed/half-open notation with an en-dash", () => {
    const classes = legendClasses([1, 2, 3]);
    expect(formatClassInterval(classes[0] as LegendClass)).toBe("[1 – 2]");
    expect(formatClassInterval(classes[1] as LegendClass)).toBe("(2 – 3]");
  });

  it("applies the supplied number formatter", () => {
    const cls: LegendClass = {
      min: 42106,
      max: 84617,
      minInclusive: true,
      maxInclusive: true,
    };
    const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
    expect(formatClassInterval(cls, fmt)).toBe("[42,106 – 84,617]");
  });
});

describe("equalIntervalBreaks", () => {
  it("splits the value range into equal-WIDTH bands", () => {
    // range 0..40 over 4 classes → 10-wide bands regardless of how many points
    expect(equalIntervalBreaks([0, 1, 2, 3, 40], 4)).toEqual([
      0, 10, 20, 30, 40,
    ]);
  });

  it("reflects spread, not rank (unlike quantile) on a skewed distribution", () => {
    // 3 low values + 1 high: equal-interval is width-based (midpoint 50),
    // quantile is count-based (interior boundary near the low cluster).
    expect(equalIntervalBreaks([0, 1, 2, 100], 2)).toEqual([0, 50, 100]);
    expect(quantileBreaks([0, 1, 2, 100], 2)).not.toEqual([0, 50, 100]);
  });

  it("drops non-finite values and collapses an all-equal distribution to one point", () => {
    expect(equalIntervalBreaks([5, 5, 5], 4)).toEqual([5]);
    expect(equalIntervalBreaks([Number.NaN, Infinity], 3)).toEqual([]);
    expect(equalIntervalBreaks([], 3)).toEqual([]);
  });
});

describe("breaksFor dispatcher", () => {
  const values = [0, 1, 2, 100];
  it("routes to the chosen classification method", () => {
    expect(breaksFor("equalInterval", values, 2)).toEqual(
      equalIntervalBreaks(values, 2),
    );
    expect(breaksFor("quantile", values, 2)).toEqual(quantileBreaks(values, 2));
  });
  it("the two methods actually differ on a skewed distribution", () => {
    expect(breaksFor("equalInterval", values, 2)).not.toEqual(
      breaksFor("quantile", values, 2),
    );
  });
});
