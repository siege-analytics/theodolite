// @vitest-environment jsdom
/* SPDX-License-Identifier: Apache-2.0 */
import { afterEach, describe, expect, it } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import type { AgentPageSpec, QueryResponse, QuerySpec } from "@theodolite/core";
import { AgentPage } from "./AgentPage";
import { deferred, makeMockClient, makeRegistry } from "./testClient";

afterEach(cleanup);

async function flushMicrotasks(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 8; i++) {
      await Promise.resolve();
    }
  });
}

const spec: AgentPageSpec = {
  id: "agent-page-see-all-swap",
  title: "Example entity",
  entity: { geoid: "E1", name: "Example entity", kind: "candidate" },
  geography: { level: "county", vintage: "2024" },
  geometryKind: "seat-box",
  datasets: [
    {
      id: "map",
      title: "Contributions by county",
      query: {
        select: [
          { field: "committee.total_receipts", agg: "sum", as: "receipts" },
        ],
        geography: { level: "county", vintage: "2024" },
        grain: [],
      },
    },
    {
      id: "donors",
      title: "Top donors",
      query: {
        select: [
          { field: "committee.total_receipts", agg: "sum", as: "receipts" },
        ],
        geography: { level: "county", vintage: "2024" },
        grain: [],
        limit: 2,
      },
    },
  ],
  map: { datasetId: "map", basemap: "osm" },
  facets: [{ id: "facet-donors", title: "Top donors", datasetId: "donors" }],
};

/** 2 of 12 rows, so the facet offers "See all". */
function truncatedResponse(): QueryResponse {
  return {
    columns: [
      { key: "geoid", type: "geoid", level: "county" },
      { key: "receipts", type: "money", level: "county" },
    ],
    rows: [
      { geoid: "48001", receipts: 500 },
      { geoid: "48003", receipts: 400 },
    ],
    total: 12,
  };
}

/** A See-all requery is the only query carrying an expanded limit: the
 * initial fetch sends the facet's own limit (2) and the map dataset none. */
function isRequery(query: QuerySpec): boolean {
  return query.limit !== undefined && query.limit > 2;
}

/** A client whose initial fetches resolve with the truncated response and
 * whose requery returns `requery` -- so a test controls exactly when, and
 * how, the requery settles. */
function makeHeldRequeryClient(
  requery: Promise<QueryResponse>,
  options?: { readonly deferReady?: boolean },
) {
  return makeMockClient({
    entitlement: "staff",
    registry: makeRegistry(),
    ...(options?.deferReady ? { deferReady: true } : {}),
    queryResponse: (query: QuerySpec) =>
      isRequery(query) ? requery : truncatedResponse(),
  });
}

function requeryCount(calls: readonly QuerySpec[]): number {
  return calls.filter(isRequery).length;
}

describe("AgentPage See-all requery across a client swap (#12)", () => {
  it("ignores a See-all rejection from a client that was swapped out mid-request", async () => {
    const staleRequery = deferred<QueryResponse>();
    const first = makeHeldRequeryClient(staleRequery.promise);
    const second = makeMockClient({
      entitlement: "staff",
      registry: makeRegistry(),
      deferReady: true,
    });

    let view!: ReturnType<typeof render>;
    await act(async () => {
      view = render(<AgentPage client={first.client} spec={spec} />);
    });
    await flushMicrotasks();
    await act(async () => {
      fireEvent.click(await screen.findByRole("button", { name: /see all/i }));
    });
    await flushMicrotasks();
    // The requery reached client A and is still in flight.
    expect(requeryCount(first.queryCalls)).toBe(1);

    await act(async () => {
      view.rerender(<AgentPage client={second.client} spec={spec} />);
    });
    await flushMicrotasks();
    expect(screen.getByText("Loading Top donors...")).not.toBeNull();

    // Client A's requery now fails. Its success path is already gated on the
    // requesting client; the failure path must be too, or A's error text
    // lands in B's page.
    await act(async () => {
      staleRequery.reject(new Error("stale client A requery rejected"));
    });
    await flushMicrotasks();

    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText(/stale client A requery rejected/)).toBeNull();
    expect(screen.getByText("Loading Top donors...")).not.toBeNull();
  });

  it("keeps the new client's See-all in-flight guard when a swapped-out client's requery settles", async () => {
    const staleRequery = deferred<QueryResponse>();
    const freshRequery = deferred<QueryResponse>();
    const first = makeHeldRequeryClient(staleRequery.promise);
    const second = makeHeldRequeryClient(freshRequery.promise, {
      deferReady: true,
    });

    let view!: ReturnType<typeof render>;
    await act(async () => {
      view = render(<AgentPage client={first.client} spec={spec} />);
    });
    await flushMicrotasks();
    await act(async () => {
      fireEvent.click(await screen.findByRole("button", { name: /see all/i }));
    });
    await flushMicrotasks();
    expect(requeryCount(first.queryCalls)).toBe(1);

    await act(async () => {
      view.rerender(<AgentPage client={second.client} spec={spec} />);
    });
    await flushMicrotasks();
    await act(async () => {
      second.markReady();
    });
    await flushMicrotasks();

    // Client B's own See-all requery goes out and stays in flight.
    await act(async () => {
      fireEvent.click(await screen.findByRole("button", { name: /see all/i }));
    });
    await flushMicrotasks();
    expect(requeryCount(second.queryCalls)).toBe(1);

    // Client A's stale requery settles. Its cleanup must not release B's
    // in-flight marker for the same facet...
    await act(async () => {
      staleRequery.reject(new Error("stale client A requery rejected"));
    });
    await flushMicrotasks();

    // ...so a second click while B's requery is pending is still ignored.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /see all/i }));
    });
    await flushMicrotasks();
    expect(requeryCount(second.queryCalls)).toBe(1);
  });
});
