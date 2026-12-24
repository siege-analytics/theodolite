// @vitest-environment jsdom
/* SPDX-License-Identifier: Apache-2.0 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import type {
  AgentPageSpec,
  DataSourceClientLike,
  FeatureCollection,
  QueryResponse,
} from "@theodolite/core";
import type { ChoroplethMapProps, ChoroplethRenderer } from "./renderer";

// Stub the default OpenLayers renderer so this test can prove WHICH renderer
// AgentPage mounts without pulling real OpenLayers (canvas/ResizeObserver,
// which jsdom has no polyfill for -- see AgentPage.test.tsx). The stub records
// the props it is handed so we can assert the real map data reaches whichever
// renderer is selected; a vacuous selection (always the same engine, or an
// engine fed no data) would fail these.
const olStub = vi.hoisted(() => ({
  renders: 0,
  lastProps: undefined as ChoroplethMapProps | undefined,
}));
vi.mock("./ChoroplethMap", () => ({
  ChoroplethMap: (props: ChoroplethMapProps) => {
    olStub.renders += 1;
    olStub.lastProps = props;
    return <div data-testid="renderer-openlayers" />;
  },
}));

// Imported AFTER the mock is declared so AgentPage picks up the stubbed
// default renderer.
const { AgentPage } = await import("./AgentPage");
const { makeMockClient } = await import("./testClient");

afterEach(() => {
  cleanup();
  olStub.renders = 0;
  olStub.lastProps = undefined;
});

const features: FeatureCollection = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      id: "48001",
      properties: { geoid: "48001", name: "Anderson" },
      geometry: { type: "Point", coordinates: [-95.65, 31.81] },
    },
  ],
};

const mapResponse: QueryResponse = {
  columns: [
    { key: "geoid", type: "geoid", level: "county" },
    { key: "receipts", type: "money", level: "county" },
  ],
  rows: [{ geoid: "48001", receipts: 500 }],
  total: 1,
};

const spec: AgentPageSpec = {
  id: "agent-page-renderer",
  title: "Renderer selection",
  entity: { geoid: "48001", name: "Anderson", kind: "county" },
  geography: { level: "county", vintage: "2024" },
  geometryKind: "seat-box",
  datasets: [
    {
      id: "map",
      title: "Receipts by county",
      query: {
        select: [
          { field: "committee.total_receipts", agg: "sum", as: "receipts" },
        ],
        geography: { level: "county", vintage: "2024" },
        grain: [],
      },
    },
  ],
  map: { datasetId: "map", basemap: "osm" },
  facets: [],
};

/** A client that actually resolves the map's features + response, so the
 * AgentPage map branch (`mapResponse && features`) mounts a renderer. */
function clientWithMap(): DataSourceClientLike {
  const mock = makeMockClient({
    entitlement: "staff",
    queryResponse: () => mapResponse,
  });
  return {
    ...mock.client,
    features: (): Promise<FeatureCollection> => Promise.resolve(features),
  };
}

async function flush(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 12; i++) {
      await Promise.resolve();
    }
  });
}

describe("AgentPage renderer selection", () => {
  it("mounts the default OpenLayers renderer and feeds it the real map data when no renderer is injected", async () => {
    await act(async () => {
      render(<AgentPage client={clientWithMap()} spec={spec} />);
    });
    await flush();

    expect(await screen.findByTestId("renderer-openlayers")).not.toBeNull();
    expect(olStub.renders).toBeGreaterThan(0);
    // The seam is wired with real data, not an empty placeholder.
    expect(olStub.lastProps?.features).toBe(features);
    expect(olStub.lastProps?.response.rows[0]?.["receipts"]).toBe(500);
    expect(olStub.lastProps?.projectionCode).toBe("EPSG:5070");
    expect(olStub.lastProps?.mapView?.basemap).toBe("osm");
    expect(typeof olStub.lastProps?.onSelect).toBe("function");
  });

  it("mounts an injected renderer instead of the default, with the identical map props (selection is not vacuous)", async () => {
    const injected: ChoroplethMapProps[] = [];
    const InjectedRenderer: ChoroplethRenderer = (props) => {
      injected.push(props);
      return <div data-testid="renderer-injected" />;
    };

    await act(async () => {
      render(
        <AgentPage
          client={clientWithMap()}
          spec={spec}
          renderer={InjectedRenderer}
        />,
      );
    });
    await flush();

    // The injected engine renders...
    expect(await screen.findByTestId("renderer-injected")).not.toBeNull();
    // ...and the default OpenLayers engine does NOT -- proving the prop
    // actually switches which component is mounted.
    expect(screen.queryByTestId("renderer-openlayers")).toBeNull();
    expect(olStub.renders).toBe(0);
    // The injected renderer receives the same contract props the default got.
    expect(injected.at(-1)?.features).toBe(features);
    expect(injected.at(-1)?.response.rows[0]?.["receipts"]).toBe(500);
    expect(injected.at(-1)?.projectionCode).toBe("EPSG:5070");
    expect(typeof injected.at(-1)?.onSelect).toBe("function");
  });
});
