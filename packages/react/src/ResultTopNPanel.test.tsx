// @vitest-environment jsdom
/* SPDX-License-Identifier: Apache-2.0 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { QueryResponse } from "@theodolite/core";
import { ResultTopNPanel } from "./ResultTopNPanel";

afterEach(cleanup);

const RESPONSE: QueryResponse = {
  columns: [
    { key: "geoid", type: "geoid" },
    { key: "name", type: "string" },
    { key: "mhi", type: "money" },
  ],
  rows: [
    { geoid: "48491020106", name: "Census Tract 201.06", mhi: 129444 },
    { geoid: "48491020107", name: "Census Tract 201.07", mhi: 98250 },
  ],
  total: 2,
  suppression: { applied: false, rule: "k>=10", affectedRows: 0 },
} as unknown as QueryResponse;

const noop = () => {};

describe("ResultTopNPanel export affordance (#4a)", () => {
  it("surfaces CSV + GeoJSON export on the COLLAPSED panel, without expanding into the table", () => {
    render(
      <ResultTopNPanel
        response={RESPONSE}
        onSelect={noop}
        exportFormats={["csv", "geojson"]}
      />,
    );
    // Still the compact top-N list (not the expanded ResultTable view)...
    expect(screen.getByText(/Showing top/i)).toBeTruthy();
    // ...yet the export is reachable right here.
    expect(screen.getByRole("button", { name: "Download CSV" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Download GeoJSON" }),
    ).toBeTruthy();
  });

  it("offers CSV but NOT GeoJSON when the host does not advertise geojson", () => {
    render(
      <ResultTopNPanel
        response={RESPONSE}
        onSelect={noop}
        exportFormats={["csv"]}
      />,
    );
    expect(screen.getByRole("button", { name: "Download CSV" })).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Download GeoJSON" }),
    ).toBeNull();
  });
});
