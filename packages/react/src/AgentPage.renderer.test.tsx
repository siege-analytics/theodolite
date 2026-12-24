// @vitest-environment jsdom
/* SPDX-License-Identifier: Apache-2.0 */
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import type {
  AgentPageSpec,
  DataSourceClientLike,
  FeatureCollection,
  QueryResponse,
} from "@theodolite/core";
import { AgentPage } from "./AgentPage";
import type { ChoroplethMapProps } from "./ChoroplethMap";
import { makeMockClient } from "./testClient";

afterEach(cleanup);

const spec: AgentPageSpec = {
  id: "agent-page-renderer",
  title: "Example entity",
  entity: { geoid: "E1", name: "Example entity", kind: "candidate" },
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

const mapResponse: QueryResponse = {
  columns: [
    { key: "geoid", type: "geoid", level: "county" },
    { key: "receipts", type: "money" },
  ],
  rows: [{ geoid: "48201", receipts: 1000 }],
  total: 1,
};

const features: FeatureCollection = { type: "FeatureCollection", features: [] };

/** A public client whose map dataset + geometry both resolve, so AgentPage
 * reaches its map-render branch (the existing map-layer test deliberately
 * leaves features pending, so the real renderer never mounts there). */
function mapReadyClient(): DataSourceClientLike {
  const mock = makeMockClient({
    entitlement: "public",
    queryResponse: () => mapResponse,
  });
  return {
    ...mock.client,
    features(): Promise<FeatureCollection> {
      return Promise.resolve(features);
    },
  };
}

async function flushMicrotasks(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 8; i++) {
      await Promise.resolve();
    }
  });
}

// The map engine is pluggable: AgentPage renders whatever `mapComponent`
// implementing ChoroplethMapProps the host passes, instead of the default
// OpenLayers ChoroplethMap. This is the seam a host uses to select the opt-in
// MapLibre renderer (or any other engine) without touching AgentPage.
describe("AgentPage pluggable map renderer", () => {
  it("renders the injected mapComponent with the map response and no default map", async () => {
    const seen: ChoroplethMapProps[] = [];
    function StubMap(props: ChoroplethMapProps) {
      seen.push(props);
      return (
        <div data-testid="stub-map">rows: {props.response.rows.length}</div>
      );
    }

    await act(async () => {
      render(
        <AgentPage
          client={mapReadyClient()}
          spec={spec}
          mapComponent={StubMap}
        />,
      );
    });
    await flushMicrotasks();

    const stub = screen.getByTestId("stub-map");
    expect(stub.textContent).toBe("rows: 1");
    // The injected renderer received the gated map response, the joined
    // geometry, and the cross-filter callback -- the full ChoroplethMapProps
    // contract, so any conforming engine is substitutable.
    expect(seen.length).toBeGreaterThan(0);
    const last = seen[seen.length - 1];
    expect(last?.response).toBe(mapResponse);
    expect(last?.features).toBe(features);
    expect(typeof last?.onSelect).toBe("function");
    expect(screen.queryByText("Loading map...")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
