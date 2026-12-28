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

// The "map" viz renders the composite via VectorOverlayMap (OL — jsdom can't mount
// it). Stub it to echo the choropleth measure + overlay layer ids, so the preserved
// composite + variable re-colour are observable.
vi.mock("./VectorOverlayMap", () => ({
  VectorOverlayMap: (props: {
    readonly layers: readonly { readonly id: string }[];
    readonly choropleth?: { readonly measureKey?: string } | undefined;
    readonly choroplethPaint?: {
      readonly method?: string;
      readonly classCount?: number;
      readonly ramp?: string;
    };
  }) => (
    <div data-testid="overlay-stub">
      <span data-testid="ov-measure">{props.choropleth?.measureKey ?? ""}</span>
      <span data-testid="ov-layers">
        {props.layers.map((l) => l.id).join(",")}
      </span>
      <span data-testid="ov-paint">
        {`${props.choroplethPaint?.method}/${props.choroplethPaint?.classCount}/${props.choroplethPaint?.ramp}`}
      </span>
    </div>
  ),
}));

import { AnalyticalView } from "./AnalyticalView";
import type { FeatureCollection } from "@theodolite/core";
import { makeMockClient } from "./testClient";

const FEATURES = {
  type: "FeatureCollection",
  features: [
    { type: "Feature", id: "1", properties: { geoid: "1" }, geometry: null },
    { type: "Feature", id: "2", properties: { geoid: "2" }, geometry: null },
  ],
} as unknown as FeatureCollection;

function specWithComposite(): AnalyticalViewSpec {
  return {
    ...spec(),
    // county/2024 = the level the mock capabilities advertise, so the map viz's
    // /features fetch runs and the choropleth base is passed.
    geography: { level: "county", vintage: "2024" },
    basemap: "none",
    layers: {
      layers: [
        { id: "store", label: "Store", kind: "point", geojson: FEATURES },
        {
          id: "trade_area",
          label: "Trade area",
          kind: "polygon",
          geojson: FEATURES,
        },
      ],
      basemap: { kind: "vector-style", styleUrl: "/static/basemap/style.json" },
      projectionCode: "EPSG:3857",
    },
  } as unknown as AnalyticalViewSpec;
}

function readyClient() {
  const { client } = makeMockClient({
    entitlement: "public",
    queryResponse: () => RESPONSE,
  });
  return { ...client, features: async () => FEATURES };
}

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

  it("renders the 'map' viz as the PRESERVED composite (choropleth base keyed to the variable + overlays), not a bare choropleth", async () => {
    // spec carries `layers` (the v2 composite) → map kind renders VectorOverlayMap
    // with the choropleth base, NOT PanelTile's bare ChoroplethMap.
    render(
      <AnalyticalView client={readyClient()} spec={specWithComposite()} />,
    );
    const vizSelect = await screen.findByRole("combobox", {
      name: /visualisation/i,
    });
    fireEvent.change(vizSelect, { target: { value: "map" } });
    const stub = await screen.findByTestId("overlay-stub");
    expect(stub).toBeTruthy();
    expect(screen.queryByTestId("paneltile")).toBeNull(); // not the bare-choropleth path
    // the overlays are preserved + the choropleth base keys on the chosen variable
    expect(screen.getByTestId("ov-layers").textContent).toBe(
      "store,trade_area",
    );
    await waitFor(() =>
      expect(screen.getByTestId("ov-measure").textContent).toBe("mhi"),
    );
    // switch variable → the composite re-colours by population
    fireEvent.change(screen.getByRole("combobox", { name: /variable/i }), {
      target: { value: "pop" },
    });
    expect(screen.getByTestId("ov-measure").textContent).toBe("pop");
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

  it("shows breaks/classes/colour controls for the map viz and drives choroplethPaint", async () => {
    render(
      <AnalyticalView client={readyClient()} spec={specWithComposite()} />,
    );
    const vizSelect = await screen.findByRole("combobox", {
      name: /visualisation/i,
    });
    // chart viz first → the choropleth styling controls are NOT shown
    expect(screen.queryByRole("combobox", { name: /breaks/i })).toBeNull();
    fireEvent.change(vizSelect, { target: { value: "map" } });
    await screen.findByTestId("overlay-stub");
    // map viz → the three controls appear, and the composite gets the defaults
    expect(screen.getByRole("combobox", { name: /breaks/i })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: /classes/i })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: /colour/i })).toBeTruthy();
    expect(screen.getByTestId("ov-paint").textContent).toBe("quantile/5/blues");
    // changing each control flows into choroplethPaint
    fireEvent.change(screen.getByRole("combobox", { name: /breaks/i }), {
      target: { value: "equalInterval" },
    });
    fireEvent.change(screen.getByRole("combobox", { name: /classes/i }), {
      target: { value: "6" },
    });
    fireEvent.change(screen.getByRole("combobox", { name: /colour/i }), {
      target: { value: "viridis" },
    });
    expect(screen.getByTestId("ov-paint").textContent).toBe(
      "equalInterval/6/viridis",
    );
  });

  it("surfaces the #82 map export control (Download PNG / GeoJSON) on the map viz", async () => {
    render(
      <AnalyticalView client={readyClient()} spec={specWithComposite()} />,
    );
    const vizSelect = await screen.findByRole("combobox", {
      name: /visualisation/i,
    });
    // chart viz first → the map export toolbar is NOT shown
    expect(screen.queryByText("Download PNG")).toBeNull();
    fireEvent.change(vizSelect, { target: { value: "map" } });
    await screen.findByTestId("overlay-stub");
    expect(screen.getByText("Download PNG")).toBeTruthy();
    expect(screen.getByText("Download PDF")).toBeTruthy();
    expect(screen.getByText("Download GeoJSON")).toBeTruthy();
  });
});
