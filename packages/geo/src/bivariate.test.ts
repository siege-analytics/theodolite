/* SPDX-License-Identifier: Apache-2.0 */
import { describe, expect, it } from "vitest";
import type { QueryResponse } from "@theodolite/core";
import {
  BIVARIATE_CLASS_COUNT,
  BIVARIATE_PALETTE,
  bivariateByGeoid,
  bivariateColor,
} from "./bivariate";

function resp(
  rows: Array<[string, number | null, number | null]>,
): QueryResponse {
  return {
    columns: [
      { key: "geoid", type: "geoid", level: "county" },
      { key: "m1", type: "money" },
      { key: "m2", type: "money" },
    ],
    rows: rows.map(([geoid, m1, m2]) => ({ geoid, name: geoid, m1, m2 })),
    total: rows.length,
  };
}

describe("bivariate colour model", () => {
  it("has a square palette matching the class count", () => {
    expect(BIVARIATE_PALETTE).toHaveLength(BIVARIATE_CLASS_COUNT);
    for (const row of BIVARIATE_PALETTE) {
      expect(row).toHaveLength(BIVARIATE_CLASS_COUNT);
    }
  });

  it("bivariateColor indexes [j][i] and clamps out-of-range", () => {
    expect(bivariateColor(0, 0)).toBe(BIVARIATE_PALETTE[0]![0]);
    expect(bivariateColor(2, 2)).toBe(BIVARIATE_PALETTE[2]![2]);
    expect(bivariateColor(9, -1)).toBe(BIVARIATE_PALETTE[0]![2]); // clamped
  });

  it("classes each measure independently → (i,j) rises with each axis", () => {
    // m1 ascends across geoids; m2 descends — so i and j move oppositely.
    const cells = bivariateByGeoid(
      resp([
        ["a", 10, 90],
        ["b", 20, 60],
        ["c", 30, 30],
        ["d", 40, 20],
        ["e", 50, 10],
        ["f", 60, 5],
      ]),
      "m1",
      "m2",
    );
    expect(cells.get("a")!.i).toBe(0); // lowest m1
    expect(cells.get("f")!.i).toBe(2); // highest m1
    expect(cells.get("a")!.j).toBe(2); // highest m2
    expect(cells.get("f")!.j).toBe(0); // lowest m2
    // colour matches the matrix cell for its (i,j)
    expect(cells.get("a")!.color).toBe(bivariateColor(0, 2));
  });

  it("colours a geoid ONLY when BOTH measures are present (honest no-data)", () => {
    const cells = bivariateByGeoid(
      resp([
        ["a", 10, 5],
        ["b", 20, null], // missing m2 → excluded
        ["c", null, 7], // missing m1 → excluded
      ]),
      "m1",
      "m2",
    );
    expect([...cells.keys()]).toEqual(["a"]);
  });
});
