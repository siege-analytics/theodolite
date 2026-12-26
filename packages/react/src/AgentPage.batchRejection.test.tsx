// @vitest-environment jsdom
/* SPDX-License-Identifier: Apache-2.0 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { DataSourceClient } from "@theodolite/core";
import type {
  AgentPageSpec,
  QuerySpec,
  TemporalWindowResponse,
} from "@theodolite/core";

// ResultTimelineChart renders real echarts, which crashes on dispose in jsdom
// (see the timeline block in AgentPage.test.tsx). Stub it with a marker so a
// resolved timeline facet is observable without rendering a chart.
vi.mock("./ResultTimelineChart", () => ({
  ResultTimelineChart: (props: {
    readonly response: TemporalWindowResponse;
  }) => <p>timeline loaded: {props.response.contract_version}</p>,
}));

import { AgentPage } from "./AgentPage";
import { makeMockClient } from "./testClient";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function flushMicrotasks(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 8; i++) {
      await Promise.resolve();
    }
  });
}

const OK_EVENT = "11111111-1111-1111-1111-111111111111";
const BAD_EVENT = "22222222-2222-2222-2222-222222222222";

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

/**
 * A mock client whose query()/temporalWindow() go through a REAL
 * DataSourceClient over a stubbed fetch, so the strict response validators
 * are what reject the malformed response -- not a hand-thrown error.
 * Responses are keyed by the first select alias (query) or event id
 * (temporal window).
 */
function makeValidatingClient(bodies: {
  readonly query: Readonly<Record<string, unknown>>;
  readonly temporal: Readonly<Record<string, unknown>>;
}) {
  vi.stubGlobal(
    "fetch",
    async (input: string, init?: RequestInit): Promise<Response> => {
      const url = new URL(input);
      if (url.pathname === "/query/") {
        const spec = JSON.parse(String(init?.body)) as QuerySpec;
        return jsonResponse(bodies.query[spec.select[0]?.as ?? ""]);
      }
      if (url.pathname === "/temporal-window/") {
        return jsonResponse(
          bodies.temporal[url.searchParams.get("event") ?? ""],
        );
      }
      throw new Error(`unexpected fetch ${input}`);
    },
  );
  const real = new DataSourceClient("http://validating.test");
  return makeMockClient({
    entitlement: "staff",
    queryResponse: (spec) => real.query(spec),
    temporalWindowResponse: (ref) => real.temporalWindow(ref),
  });
}

function validQueryBody(alias: string, geoid: string) {
  return {
    columns: [
      { key: "geoid", type: "geoid", level: "county" },
      { key: alias, type: "money", level: "county" },
    ],
    rows: [{ geoid, [alias]: 500 }],
    total: 1,
  };
}

/** Malformed: no numeric `total`, which DataSourceClient.query() rejects. */
function malformedQueryBody(alias: string) {
  return {
    columns: validQueryBody(alias, "48999").columns,
    rows: [{ geoid: "48999", [alias]: 500 }],
  };
}

const validTemporalBody = {
  event: null,
  window: {
    start: "2024-01-01",
    end: null,
    pre_days: 7,
    post_days: 7,
    duration_mode: null,
  },
  agents: [],
  financial: {
    windowed: { available: false, reason: "no data", grain: null },
    cycle_context: { by_agent: {}, note: "" },
  },
  contract_version: "ok-1",
};

/** Malformed: no `financial`, which DataSourceClient.temporalWindow() rejects. */
const malformedTemporalBody = {
  event: null,
  window: validTemporalBody.window,
  agents: [],
  contract_version: "bad-1",
};

function dataset(id: string, alias: string) {
  return {
    id,
    title: id,
    query: {
      select: [
        { field: "committee.total_receipts", agg: "sum" as const, as: alias },
      ],
      geography: { level: "county", vintage: "2024" },
      grain: [],
    },
  };
}

const spec: AgentPageSpec = {
  id: "agent-page-batch",
  title: "Example entity",
  entity: { geoid: "E1", name: "Example entity", kind: "candidate" },
  geography: { level: "county", vintage: "2024" },
  geometryKind: "seat-box",
  datasets: [
    dataset("map", "map_receipts"),
    dataset("donors", "receipts"),
    dataset("broken", "broken_receipts"),
  ],
  map: { datasetId: "map", basemap: "osm" },
  facets: [
    { id: "facet-donors", title: "Top donors", datasetId: "donors" },
    { id: "facet-broken", title: "Broken facet", datasetId: "broken" },
    {
      id: "timeline-ok",
      title: "Good timeline",
      kind: "timeline",
      temporalRef: { event: OK_EVENT },
    },
    {
      id: "timeline-bad",
      title: "Bad timeline",
      kind: "timeline",
      temporalRef: { event: BAD_EVENT },
    },
  ],
};

describe("AgentPage batch with one rejected response (#13)", () => {
  it("keeps the valid sibling facets and shows an error only on the rejected one", async () => {
    const mock = makeValidatingClient({
      query: {
        map_receipts: validQueryBody("map_receipts", "48001"),
        receipts: validQueryBody("receipts", "48003"),
        broken_receipts: malformedQueryBody("broken_receipts"),
      },
      temporal: {
        [OK_EVENT]: validTemporalBody,
        [BAD_EVENT]: malformedTemporalBody,
      },
    });

    await act(async () => {
      render(<AgentPage client={mock.client} spec={spec} />);
    });
    await flushMicrotasks();

    // All three dataset queries and both timelines were dispatched.
    expect(mock.queryCalls).toHaveLength(3);
    expect(mock.temporalWindowCalls).toHaveLength(2);

    // The valid sibling facet keeps its rows.
    expect(await screen.findByText("48003")).not.toBeNull();
    expect(screen.queryByText("Loading Top donors...")).toBeNull();

    // The rejected facet shows its own error state, not a perpetual Loading.
    expect(screen.getByText("Could not load Broken facet.")).not.toBeNull();
    expect(screen.queryByText("Loading Broken facet...")).toBeNull();
    expect(screen.queryByText("48999")).toBeNull();

    // Same containment for timelines: the valid one renders, the rejected one
    // shows its own error.
    expect(await screen.findByText("timeline loaded: ok-1")).not.toBeNull();
    expect(
      await screen.findByText("Could not load Bad timeline."),
    ).not.toBeNull();
    expect(screen.queryByText("Loading Bad timeline...")).toBeNull();

    // The rejections came from the strict client validators. (The page-level
    // alert is shared by the dataset and timeline fetches, so it carries
    // whichever batch settled last.)
    const alerts = screen.getAllByRole("alert").map((a) => a.textContent);
    expect(
      alerts.some((text) =>
        /DataSourceClient\.(query|temporalWindow)\(\)/.test(text ?? ""),
      ),
    ).toBe(true);
  });

  it("shows a rejected facet's error while a sibling request is still pending", async () => {
    // "receipts" never settles; "broken_receipts" is rejected. The rejection
    // must surface without waiting for the hung sibling.
    const mock = makeMockClient({
      entitlement: "staff",
      queryResponse: (query) => {
        if (query.select[0]?.as === "broken_receipts") {
          throw new Error("DataSourceClient.query(): rejected for test");
        }
        return new Promise<never>(() => {});
      },
    });

    await act(async () => {
      render(<AgentPage client={mock.client} spec={spec} />);
    });
    await flushMicrotasks();

    expect(
      await screen.findByText("Could not load Broken facet."),
    ).not.toBeNull();
    expect(screen.getByText("Loading Top donors...")).not.toBeNull();
  });

  it("shows a map error when the map's own dataset is rejected, without dropping facet data", async () => {
    const mock = makeValidatingClient({
      query: {
        map_receipts: malformedQueryBody("map_receipts"),
        receipts: validQueryBody("receipts", "48003"),
        broken_receipts: validQueryBody("broken_receipts", "48005"),
      },
      temporal: {
        [OK_EVENT]: validTemporalBody,
        [BAD_EVENT]: validTemporalBody,
      },
    });

    await act(async () => {
      render(<AgentPage client={mock.client} spec={spec} />);
    });
    await flushMicrotasks();

    expect(await screen.findByText("48003")).not.toBeNull();
    expect(screen.getByText("48005")).not.toBeNull();
    expect(screen.getByText("Could not load map data.")).not.toBeNull();
    expect(screen.queryByText("Loading map...")).toBeNull();
  });
});
