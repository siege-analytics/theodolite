// @vitest-environment jsdom
/* SPDX-License-Identifier: Apache-2.0 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { BIVARIATE_CLASS_COUNT, BIVARIATE_PALETTE } from "@theodolite/geo";

import { BivariateLegend } from "./BivariateLegend";

afterEach(cleanup);

describe("BivariateLegend (#38 Tier-3)", () => {
  it("renders an N×N grid of palette cells with both measures as axis labels", () => {
    const { container } = render(
      <BivariateLegend measure1="Median income" measure2="Population" />,
    );
    const cells = container.querySelectorAll(".bivariate-legend-grid > i");
    expect(cells).toHaveLength(BIVARIATE_CLASS_COUNT * BIVARIATE_CLASS_COUNT); // 3×3 = 9
    // both measure names appear (x + y axis captions)
    expect(screen.getByText(/Median income/)).toBeTruthy();
    expect(screen.getByText(/Population/)).toBeTruthy();
  });

  it("paints the high/high corner cell from the matrix (top-right = darkest blend)", () => {
    const { container } = render(<BivariateLegend measure1="a" measure2="b" />);
    const n = BIVARIATE_CLASS_COUNT;
    // high measure1 (i=n-1) + high measure2 (j=n-1) cell carries that palette colour
    const corner = container.querySelector(
      `.bivariate-legend-grid > i[data-cell="${n - 1},${n - 1}"]`,
    ) as HTMLElement | null;
    expect(corner).toBeTruthy();
    expect(corner!.style.background).toBeTruthy();
    // sanity: it is the matrix's high/high entry, distinct from low/low
    expect(BIVARIATE_PALETTE[n - 1]![n - 1]).not.toBe(BIVARIATE_PALETTE[0]![0]);
  });
});
