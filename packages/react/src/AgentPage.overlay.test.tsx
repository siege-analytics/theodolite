// @vitest-environment jsdom
/* SPDX-License-Identifier: Apache-2.0 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type {
  AgentPageSpec,
  FeatureCollection,
  LayerSpec,
  QueryResponse,
} from "@theodolite/core";

// VectorOverlayMap mounts a real OpenLayers map, which this repo's jsdom
// cannot instantiate (same toolchain gap ChoroplethMap has -- see
// AgentPage.test.tsx). Stub it with a marker that echoes the props AgentPage
// passes, so the COMPOSITION (does AgentPage mount the overlay, with which
// layers/basemap/projection, and -- #4275 -- with which choropleth base) is
// observable without OpenLayers. The real rendering + legend/toggle behaviour
// is covered OL-free by OverlayLegend.test.tsx and geo/overlay.test.ts.
vi.mock("./VectorOverlayMap", () => ({
  VectorOverlayMap: (props: {
    readonly layers: readonly LayerSpec[];
    readonly basemap?: unknown;
    readonly basemapOptions?: readonly { readonly label: string }[];
    readonly catchmentOptions?: readonly { readonly label: string }[];
    readonly projectionCode?: string;
    readonly choropleth?: { readonly measureKey?: string };
  }) => (
    <div data-testid="overlay-stub">
      <span data-testid="overlay-ids">
        {props.layers.map((l) => l.id).join(",")}
      </span>
      <span data-testid="overlay-basemap">{String(props.basemap)}</span>
      <span data-testid="overlay-projection">{props.projectionCode}</span>
      <span data-testid="overlay-choropleth">
        {props.choropleth ? `yes:${props.choropleth.measureKey}` : "no"}
      </span>
      <span data-testid="overlay-basemap-opts">
        {props.basemapOptions
          ? props.basemapOptions.map((o) => o.label).join(",")
          : "undefined"}
      </span>
      <span data-testid="overlay-catchment-opts">
        {props.catchmentOptions
          ? props.catchmentOptions.map((o) => o.label).join(",")
          : "undefined"}
      </span>
    </div>
  ),
}));
// ChoroplethMap also mounts OpenLayers; stub it so the choropleth-ONLY branch
// (map, no layers) is observable in jsdom.
vi.mock("./ChoroplethMap", () => ({
  ChoroplethMap: () => <div data-testid="choropleth-stub" />,
}));

import { AgentPage } from "./AgentPage";
import { makeMockClient } from "./testClient";

afterEach(cleanup);

const samplePoint = {
  type: "Feature",
  geometry: { type: "Point", coordinates: [-97.7, 30.5] },
  properties: {},
};

// A resolvable boundary FeatureCollection + a per-geoid value response, so the
// combined (map + layers) render path -- which gates on features AND the map
// dataset response -- can actually complete in a test.
const FEATURES: FeatureCollection = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      id: "48491020106",
      properties: { geoid: "48491020106", name: "Census Tract 201.06" },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [-97.8, 30.4],
            [-97.6, 30.4],
            [-97.6, 30.6],
            [-97.8, 30.6],
            [-97.8, 30.4],
          ],
        ],
      },
    },
  ],
} as unknown as FeatureCollection;
const RESPONSE: QueryResponse = {
  columns: [
    { key: "geoid", type: "geoid" },
    { key: "name", type: "string" },
    { key: "mhi", type: "money" },
  ],
  rows: [{ geoid: "48491020106", name: "Census Tract 201.06", mhi: 129444 }],
  total: 1,
  suppression: { applied: false, rule: "k>=10", affectedRows: 0 },
} as unknown as QueryResponse;

/** A mock client whose features() + query() RESOLVE, so the combined
 * choropleth-with-overlays render path completes. */
function readyClient() {
  const { client } = makeMockClient({
    entitlement: "public",
    queryResponse: () => RESPONSE,
  });
  return { ...client, features: async () => FEATURES };
}

function baseSpec(): AgentPageSpec {
  return {
    id: "market-map",
    title: "Market analytical map",
    entity: { geoid: "48491", name: "Williamson County, TX", kind: "county" },
    geography: { level: "county", vintage: "2024" },
    geometryKind: "boundary",
    datasets: [
      {
        id: "mhi",
        title: "Median household income",
        query: {
          // committee.total_receipts is the default mock registry's PUBLIC field
          // (testClient.makeRegistry) -- so the public-tier restricted-field gate
          // keeps the select and the map dataset actually dispatches. The alias
          // is the measure the choropleth base keys on.
          select: [
            { field: "committee.total_receipts", agg: "sum", as: "mhi" },
          ],
          geography: { level: "county", vintage: "2024" },
          grain: ["geoid"],
        },
      },
    ],
    map: { datasetId: "mhi", basemap: "none", measureKey: "mhi" },
    facets: [],
  };
}

describe("AgentPage vector-overlay stage", () => {
  it("composites overlays ONTO the choropleth canvas (one VectorOverlayMap with a choropleth base) when both map and layers are present", async () => {
    const spec: AgentPageSpec = {
      ...baseSpec(),
      layers: {
        basemap: "none",
        projectionCode: "EPSG:5070",
        layers: [
          { id: "store", label: "Store", kind: "point", geojson: samplePoint },
          {
            id: "competitors",
            label: "Competitors",
            kind: "point",
            geojson: samplePoint,
          },
        ],
      },
    };
    render(<AgentPage client={readyClient()} spec={spec} />);
    // Exactly ONE overlay map, carrying the overlays AND the choropleth base --
    // not a separate choropleth region + overlay region.
    const stub = await screen.findByTestId("overlay-stub");
    expect(stub).toBeTruthy();
    expect(screen.getAllByTestId("overlay-stub")).toHaveLength(1);
    expect(screen.getByTestId("overlay-ids").textContent).toBe(
      "store,competitors",
    );
    expect(screen.getByTestId("overlay-basemap").textContent).toBe("none");
    expect(screen.getByTestId("overlay-projection").textContent).toBe(
      "EPSG:5070",
    );
    // The choropleth base is passed in, keyed to the map's measure.
    expect(screen.getByTestId("overlay-choropleth").textContent).toBe(
      "yes:mhi",
    );
    // The standalone ChoroplethMap region is NOT also rendered.
    expect(screen.queryByTestId("choropleth-stub")).toBeNull();
  });

  it("forwards basemapOptions + catchmentOptions to the composite VectorOverlayMap so the #59-C switchers render (wiring gap fix, Dheeraj eyeball 2026-12-27)", async () => {
    const spec: AgentPageSpec = {
      ...baseSpec(),
      layers: {
        basemap: "none",
        projectionCode: "EPSG:3857",
        layers: [
          { id: "store", label: "Store", kind: "point", geojson: samplePoint },
          {
            id: "catchment",
            label: "Trade area",
            kind: "polygon",
            geojson: samplePoint,
          },
        ],
        basemapOptions: [
          {
            label: "Streets",
            basemap: {
              kind: "vector-style",
              styleUrl: "/static/basemap/style.json",
            },
          },
          { label: "None", basemap: "none" },
        ],
        catchmentOptions: [{ label: "Trade area", layerId: "catchment" }],
      },
    };
    render(<AgentPage client={readyClient()} spec={spec} />);
    await screen.findByTestId("overlay-stub");
    expect(screen.getByTestId("overlay-basemap-opts").textContent).toBe(
      "Streets,None",
    );
    expect(screen.getByTestId("overlay-catchment-opts").textContent).toBe(
      "Trade area",
    );
  });

  it("falls back to the choropleth map's basemap when the overlay omits its own", async () => {
    const spec: AgentPageSpec = {
      ...baseSpec(),
      map: { datasetId: "mhi", basemap: "osm", measureKey: "mhi" },
      layers: {
        layers: [
          { id: "store", label: "Store", kind: "point", geojson: samplePoint },
        ],
      },
    };
    render(<AgentPage client={readyClient()} spec={spec} />);
    await screen.findByTestId("overlay-stub");
    expect(screen.getByTestId("overlay-basemap").textContent).toBe("osm");
    expect(screen.getByTestId("overlay-choropleth").textContent).toBe(
      "yes:mhi",
    );
  });

  it("renders the standalone choropleth (no overlay) when the page has a map but NO layers", async () => {
    render(<AgentPage client={readyClient()} spec={baseSpec()} />);
    await screen.findByTestId("choropleth-stub");
    expect(screen.queryByTestId("overlay-stub")).toBeNull();
  });

  it("renders an overlay-only page (no map/facets/datasets) with a 'coming' placeholder and the overlay, no choropleth", () => {
    const { client } = makeMockClient({ entitlement: "public" });
    // The overlay-only shape: no datasets/map/facets, only a layers stage.
    const spec: AgentPageSpec = {
      id: "market-map",
      title: "Market analytical map",
      entity: { geoid: "48491", name: "Fastime", kind: "store" },
      geography: { level: "tract", vintage: "2022" },
      datasets: [],
      layers: {
        basemap: "none",
        layers: [
          { id: "store", label: "Store", kind: "point", geojson: samplePoint },
        ],
        basemapOptions: [
          {
            label: "Streets",
            basemap: {
              kind: "vector-style",
              styleUrl: "/static/basemap/style.json",
            },
          },
          { label: "None", basemap: "none" },
        ],
      },
    };
    render(<AgentPage client={client} spec={spec} />);
    // Overlay present (its own region); choropleth replaced by an honest
    // placeholder, not an error; no choropleth base fed to the overlay.
    expect(screen.getByTestId("overlay-stub")).toBeTruthy();
    expect(screen.getByTestId("overlay-choropleth").textContent).toBe("no");
    // The #59-C basemap switcher options reach the overlay-only map too.
    expect(screen.getByTestId("overlay-basemap-opts").textContent).toBe(
      "Streets,None",
    );
    expect(screen.getByText(/coming soon/i)).toBeTruthy();
    expect(screen.queryByText(/Could not load map data/i)).toBeNull();
    expect(screen.queryByText(/Loading map/i)).toBeNull();
  });
});
