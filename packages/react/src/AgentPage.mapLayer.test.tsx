// @vitest-environment jsdom
/* SPDX-License-Identifier: Apache-2.0 */
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import type {
  AgentPageSpec,
  DataSourceClientLike,
  FeatureCollection,
} from "@theodolite/core";
import { AgentPage } from "./AgentPage";
import { makeMockClient } from "./testClient";

afterEach(cleanup);

const spec: AgentPageSpec = {
  id: "agent-page-map-layer",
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

async function flushMicrotasks(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 8; i++) {
      await Promise.resolve();
    }
  });
}

/** A mock client (capabilities advertise only "county") that records every
 * level features() is asked for and never resolves the request. */
function clientRecordingFeatures(): {
  readonly client: DataSourceClientLike;
  readonly featureLevels: string[];
} {
  const mock = makeMockClient({ entitlement: "public" });
  const featureLevels: string[] = [];
  const client: DataSourceClientLike = {
    ...mock.client,
    features(level: string): Promise<FeatureCollection> {
      featureLevels.push(level);
      return new Promise<FeatureCollection>(() => {});
    },
  };
  return { client, featureLevels };
}

// Geometry exists only for the levels a backend advertises in
// `capabilities.levels`. A page keyed by any other level has no map layer, so
// AgentPage must not request features for it (that request can only fail and
// would surface as an error alert) and must say there is no map instead.
describe("AgentPage map layer availability", () => {
  it("does not request features for a level the capabilities do not advertise", async () => {
    const { client, featureLevels } = clientRecordingFeatures();
    const entitySpec: AgentPageSpec = {
      ...spec,
      geography: { level: "entity", vintage: "2024" },
    };
    await act(async () => {
      render(<AgentPage client={client} spec={entitySpec} />);
    });
    await flushMicrotasks();

    expect(featureLevels).toEqual([]);
    expect(screen.getByText("No map is available for this view.")).toBeTruthy();
    expect(screen.queryByText("Loading map...")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("requests features for an advertised level and keeps the loading state until they arrive", async () => {
    const { client, featureLevels } = clientRecordingFeatures();
    await act(async () => {
      render(<AgentPage client={client} spec={spec} />);
    });
    await flushMicrotasks();

    expect(featureLevels).toEqual(["county"]);
    expect(screen.getByText("Loading map...")).toBeTruthy();
    expect(screen.queryByText("No map is available for this view.")).toBeNull();
  });
});
