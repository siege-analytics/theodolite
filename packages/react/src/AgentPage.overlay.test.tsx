// @vitest-environment jsdom
/* SPDX-License-Identifier: Apache-2.0 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { AgentPageSpec, LayerSpec } from "@theodolite/core";

// VectorOverlayMap mounts a real OpenLayers map, which this repo's jsdom
// cannot instantiate (same toolchain gap ChoroplethMap has -- see
// AgentPage.test.tsx). Stub it with a marker that echoes the props AgentPage
// passes, so the COMPOSITION (does AgentPage mount the overlay, with which
// layers/basemap/projection) is observable without OpenLayers. The real
// rendering + legend/toggle behaviour is covered OL-free by
// OverlayLegend.test.tsx and geo/overlay.test.ts.
vi.mock("./VectorOverlayMap", () => ({
  VectorOverlayMap: (props: {
    readonly layers: readonly LayerSpec[];
    readonly basemap?: unknown;
    readonly projectionCode?: string;
  }) => (
    <div data-testid="overlay-stub">
      <span data-testid="overlay-ids">
        {props.layers.map((l) => l.id).join(",")}
      </span>
      <span data-testid="overlay-basemap">{String(props.basemap)}</span>
      <span data-testid="overlay-projection">{props.projectionCode}</span>
    </div>
  ),
}));

import { AgentPage } from "./AgentPage";
import { makeMockClient } from "./testClient";

afterEach(cleanup);

const samplePoint = {
  type: "Feature",
  geometry: { type: "Point", coordinates: [-97.7, 30.5] },
  properties: {},
};

function baseSpec(): AgentPageSpec {
  return {
    id: "market-map",
    title: "Market analytical map",
    entity: { geoid: "48491", name: "Williamson County, TX", kind: "county" },
    geography: { level: "tract", vintage: "2022" },
    geometryKind: "boundary",
    datasets: [
      {
        id: "mhi",
        title: "Median household income",
        query: {
          select: [
            { field: "acs.median_household_income", agg: "value", as: "mhi" },
          ],
          geography: { level: "tract", vintage: "2022" },
          grain: ["geoid"],
        },
      },
    ],
    map: { datasetId: "mhi", basemap: "none", measureKey: "mhi" },
    facets: [],
  };
}

describe("AgentPage vector-overlay stage", () => {
  it("mounts the overlay with the spec's layers, basemap and projection when spec.layers is present", () => {
    const { client } = makeMockClient({ entitlement: "public" });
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
    render(<AgentPage client={client} spec={spec} />);
    expect(screen.getByTestId("overlay-stub")).toBeTruthy();
    expect(screen.getByTestId("overlay-ids").textContent).toBe(
      "store,competitors",
    );
    expect(screen.getByTestId("overlay-basemap").textContent).toBe("none");
    expect(screen.getByTestId("overlay-projection").textContent).toBe(
      "EPSG:5070",
    );
  });

  it("does NOT mount the overlay when spec.layers is absent (choropleth-only page)", () => {
    const { client } = makeMockClient({ entitlement: "public" });
    render(<AgentPage client={client} spec={baseSpec()} />);
    expect(screen.queryByTestId("overlay-stub")).toBeNull();
  });

  it("falls back to the choropleth map's basemap when the overlay omits its own", () => {
    const { client } = makeMockClient({ entitlement: "public" });
    const spec: AgentPageSpec = {
      ...baseSpec(),
      map: { datasetId: "mhi", basemap: "osm", measureKey: "mhi" },
      layers: {
        layers: [
          { id: "store", label: "Store", kind: "point", geojson: samplePoint },
        ],
      },
    };
    render(<AgentPage client={client} spec={spec} />);
    expect(screen.getByTestId("overlay-basemap").textContent).toBe("osm");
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
      },
    };
    render(<AgentPage client={client} spec={spec} />);
    // Overlay present; choropleth replaced by an honest placeholder, not an error.
    expect(screen.getByTestId("overlay-stub")).toBeTruthy();
    expect(screen.getByText(/coming soon/i)).toBeTruthy();
    expect(screen.queryByText(/Could not load map data/i)).toBeNull();
    expect(screen.queryByText(/Loading map/i)).toBeNull();
  });
});
