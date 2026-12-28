// @vitest-environment jsdom
/* SPDX-License-Identifier: Apache-2.0 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type {
  AnalyticalViewSpec,
  PanelSpec,
  QueryResponse,
} from "@theodolite/core";

// PanelTile mounts OpenLayers/ECharts; jsdom can't. Stub it to echo the panel
// KIND and the response's measure column keys, so the viz-type switch and the
// variable PROJECTION are observable without a real renderer.
vi.mock("./PanelTile", () => ({
  PanelTile: (props: {
    readonly panel: PanelSpec;
    readonly response: QueryResponse | undefined;
  }) => (
    <div data-testid="paneltile">
      <span data-testid="pt-kind">{props.panel.kind}</span>
      <span data-testid="pt-measure">
        {props.panel.mapView?.measureKey ?? ""}
      </span>
      <span data-testid="pt-cols">
        {(props.response?.columns ?? []).map((c) => c.key).join(",")}
      </span>
    </div>
  ),
}));

import { AnalyticalView } from "./AnalyticalView";
import { makeMockClient } from "./testClient";

afterEach(cleanup);

const RESPONSE: QueryResponse = {
  columns: [
    { key: "geoid", type: "geoid" },
    { key: "name", type: "string" },
    { key: "mhi", type: "money" },
    { key: "pop", type: "number" },
  ],
  rows: [
    { geoid: "1", name: "Tract 1", mhi: 90000, pop: 4200 },
    { geoid: "2", name: "Tract 2", mhi: 70000, pop: 5100 },
  ],
  total: 2,
  suppression: { applied: false, rule: "k>=10", affectedRows: 0 },
} as unknown as QueryResponse;

function spec(): AnalyticalViewSpec {
  return {
    id: "market",
    title: "Market analytical view",
    geography: { level: "tract", vintage: "2022" },
    dataset: {
      id: "acs",
      title: "ACS",
      query: {
        select: [
          { field: "acs.median_household_income", agg: "value", as: "mhi" },
          { field: "acs.total_population", agg: "value", as: "pop" },
        ],
        geography: { level: "tract", vintage: "2022" },
        grain: ["geoid"],
      },
    },
    vizKinds: ["chart", "table", "rose", "map"],
    variables: [
      { key: "mhi", label: "Median household income" },
      { key: "pop", label: "Population" },
    ],
  } as unknown as AnalyticalViewSpec;
}

function client() {
  const { client } = makeMockClient({
    entitlement: "public",
    queryResponse: () => RESPONSE,
  });
  return client;
}

describe("AnalyticalView — viz-type switcher + variable picker (sm#4206 v3)", () => {
  it("renders the first viz kind and switches viz type live (chart → table → rose)", async () => {
    render(<AnalyticalView client={client()} spec={spec()} />);
    await screen.findByTestId("paneltile");
    // initial = first vizKind
    expect(screen.getByTestId("pt-kind").textContent).toBe("chart");
    const vizSelect = screen.getByRole("combobox", { name: /visualisation/i });
    fireEvent.change(vizSelect, { target: { value: "table" } });
    expect(screen.getByTestId("pt-kind").textContent).toBe("table");
    fireEvent.change(vizSelect, { target: { value: "rose" } });
    expect(screen.getByTestId("pt-kind").textContent).toBe("rose");
    fireEvent.change(vizSelect, { target: { value: "map" } });
    expect(screen.getByTestId("pt-kind").textContent).toBe("map");
  });

  it("projects the response to the picked variable so charts plot the chosen column", async () => {
    render(<AnalyticalView client={client()} spec={spec()} />);
    await screen.findByTestId("paneltile");
    // default variable = first (mhi): projected columns are geoid/name/mhi (NOT pop)
    await waitFor(() =>
      expect(screen.getByTestId("pt-cols").textContent).toBe("geoid,name,mhi"),
    );
    expect(screen.getByTestId("pt-measure").textContent).toBe("mhi");
    // switch variable → population: projection now carries pop, not mhi
    const varSelect = screen.getByRole("combobox", { name: /variable/i });
    fireEvent.change(varSelect, { target: { value: "pop" } });
    expect(screen.getByTestId("pt-cols").textContent).toBe("geoid,name,pop");
    expect(screen.getByTestId("pt-measure").textContent).toBe("pop");
  });

  it("offers every spec vizKind as a switcher option", async () => {
    render(<AnalyticalView client={client()} spec={spec()} />);
    await screen.findByTestId("paneltile");
    const vizSelect = screen.getByRole("combobox", {
      name: /visualisation/i,
    }) as HTMLSelectElement;
    const values = Array.from(vizSelect.options).map((o) => o.value);
    expect(values).toEqual(["chart", "table", "rose", "map"]);
  });
});
