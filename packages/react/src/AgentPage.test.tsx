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
import type {
  AgentPageSpec,
  QueryResponse,
  QuerySpec,
  Registry,
} from "@theodolite/core";
import { AgentPage } from "./AgentPage";
import { makeMockClient, makeRegistry } from "./testClient";

afterEach(cleanup);

const spec: AgentPageSpec = {
  id: "agent-page-1",
  title: "Rep. Talarico",
  entity: { geoid: "H2TX35123", name: "James Talarico", kind: "candidate" },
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
  ],
  map: { datasetId: "map", basemap: "osm" },
  facets: [],
};

/** Flush a handful of microtask turns -- the reviewer reproduced the race
 * within ~4 flushed microtasks of the swap. */
async function flushMicrotasks(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 8; i++) {
      await Promise.resolve();
    }
  });
}

describe("AgentPage client-swap race", () => {
  it("does not query a newly-swapped client until ITS OWN capabilities resolve", async () => {
    const a = makeMockClient({ entitlement: "staff" });
    const b = makeMockClient({ entitlement: "public", deferReady: true });

    let view!: ReturnType<typeof render>;
    await act(async () => {
      view = render(<AgentPage client={a.client} spec={spec} />);
    });
    await flushMicrotasks();

    // Client A resolved immediately -> its query fires. Nothing hit B yet.
    expect(a.queryCalls.length).toBeGreaterThan(0);
    expect(b.queryCalls.length).toBe(0);

    // Swap to B, whose registry/capabilities are still pending. The three
    // client-dependent effects all fire this commit with the render's captured
    // registryReady (still true from A) -- the pre-fix leak fired a query at B
    // here, gated by A's entitlement.
    await act(async () => {
      view.rerender(<AgentPage client={b.client} spec={spec} />);
    });
    await flushMicrotasks();

    // Race closed: no query reached B while B's own capabilities are unresolved.
    expect(b.queryCalls.length).toBe(0);

    // Once B's own registry+capabilities resolve, B's query fires normally.
    await act(async () => {
      b.markReady();
    });
    await flushMicrotasks();
    expect(b.queryCalls.length).toBeGreaterThan(0);
  });
});

describe("AgentPage See-all requery", () => {
  const restrictedFieldSpec: AgentPageSpec = {
    id: "agent-page-2",
    title: "Rep. Talarico",
    entity: { geoid: "H2TX35123", name: "James Talarico", kind: "candidate" },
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
            // Aliased as "name" -- topNRows() reads row["name"] directly (not
            // via firstMeasureKey), so this is the alias that makes stripping
            // this restricted field an OBSERVABLE difference in what renders,
            // not just an internal state change nothing asserts against.
            { field: "committee.donor_name", agg: "value", as: "name" },
          ],
          where: {
            combinator: "and",
            rules: [
              {
                field: "committee.donor_name",
                operator: "=",
                value: "example",
              },
            ],
          },
          geography: { level: "county", vintage: "2024" },
          grain: [],
          limit: 2,
        },
      },
    ],
    map: { datasetId: "map", basemap: "osm" },
    facets: [{ id: "facet-donors", title: "Top donors", datasetId: "donors" }],
  };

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

  function expandedResponse(n: number): QueryResponse {
    return {
      columns: [
        { key: "geoid", type: "geoid", level: "county" },
        { key: "receipts", type: "money", level: "county" },
      ],
      rows: Array.from({ length: n }, (_, i) => ({
        geoid: `4800${i}`,
        receipts: 500 - i,
      })),
      total: n,
    };
  }

  /** A mock client whose query() distinguishes the initial (limit<=2) fetch
   * from a requery (any other limit) by response shape, and records every
   * QuerySpec sent so tests can inspect where/limit on the requery. */
  function makeSeeAllClient(options: {
    readonly entitlement: "public" | "authenticated" | "staff";
    readonly requeryRowCount: number;
  }) {
    const calls: QuerySpec[] = [];
    const mock = makeMockClient({
      entitlement: options.entitlement,
      registry: makeRegistry(),
      queryResponse: (spec: QuerySpec) => {
        calls.push(spec);
        if ((spec.limit ?? Infinity) <= 2) {
          return truncatedResponse();
        }
        return expandedResponse(options.requeryRowCount);
      },
    });
    return { ...mock, calls };
  }

  it("re-issues the facet's query with an expanded, capped limit on click", async () => {
    const mock = makeSeeAllClient({
      entitlement: "staff",
      requeryRowCount: 12,
    });
    await act(async () => {
      render(<AgentPage client={mock.client} spec={restrictedFieldSpec} />);
    });
    await flushMicrotasks();

    const seeAllButton = await screen.findByRole("button", {
      name: /see all/i,
    });
    await act(async () => {
      fireEvent.click(seeAllButton);
    });
    await flushMicrotasks();

    const requery = mock.calls[mock.calls.length - 1];
    expect(requery).toBeDefined();
    // total (12) is well under SEE_ALL_CAP (500) -- expect exactly the total,
    // not the cap, and never the original truncated limit (2).
    expect(requery?.limit).toBe(12);
    expect(requery?.limit).not.toBe(2);
  });

  it("caps the expanded limit rather than requesting an unbounded total", async () => {
    // Truncated response reports a total far above SEE_ALL_CAP.
    const mockWithHugeTotal = makeMockClient({
      entitlement: "staff",
      registry: makeRegistry(),
      queryResponse: (spec: QuerySpec) => {
        if ((spec.limit ?? Infinity) <= 2) {
          return { ...truncatedResponse(), total: 3412 };
        }
        return expandedResponse(500);
      },
    });
    await act(async () => {
      render(
        <AgentPage
          client={mockWithHugeTotal.client}
          spec={restrictedFieldSpec}
        />,
      );
    });
    await flushMicrotasks();

    const seeAllButton = await screen.findByRole("button", {
      name: /see all/i,
    });
    await act(async () => {
      fireEvent.click(seeAllButton);
    });
    await flushMicrotasks();

    const requery =
      mockWithHugeTotal.queryCalls[mockWithHugeTotal.queryCalls.length - 1];
    expect(requery?.limit).toBe(500); // SEE_ALL_CAP, not 3412
  });

  it("strips a restricted-field WHERE predicate from the requery, same as the initial fetch", async () => {
    const mock = makeSeeAllClient({
      entitlement: "public",
      requeryRowCount: 12,
    });
    await act(async () => {
      render(<AgentPage client={mock.client} spec={restrictedFieldSpec} />);
    });
    await flushMicrotasks();

    const seeAllButton = await screen.findByRole("button", {
      name: /see all/i,
    });
    await act(async () => {
      fireEvent.click(seeAllButton);
    });
    await flushMicrotasks();

    const requery = mock.calls[mock.calls.length - 1];
    // The original dataset query's `where` references the restricted field
    // committee.donor_name. A public (un-entitled) viewer's requery must have
    // that predicate stripped -- exactly like the initial fetch already does
    // -- not sent through unchanged. (JSON.stringify(undefined) is the
    // literal `undefined`, not a string, so guard with `?? null` first --
    // an entirely-stripped-to-undefined `where` is itself a pass here.)
    expect(JSON.stringify(requery?.where ?? null)).not.toContain("donor_name");
  });

  it("omits restricted columns from the expanded response for a public viewer, same as the initial fetch", async () => {
    // "name" is the alias for the restricted committee.donor_name field on the
    // "donors" dataset's select (see restrictedFieldSpec above) -- topNRows()
    // reads row["name"] directly, so if the requery's gating fails to strip
    // it, "Jane Doe" renders; if gating correctly strips it, the row falls
    // back to its geoid ("48005") as the displayed name instead.
    const mock = makeMockClient({
      entitlement: "public",
      registry: makeRegistry(),
      queryResponse: (spec: QuerySpec) => {
        if ((spec.limit ?? Infinity) <= 2) {
          return truncatedResponse();
        }
        return {
          columns: [
            { key: "geoid", type: "geoid", level: "county" },
            { key: "receipts", type: "money", level: "county" },
            { key: "name", type: "category", level: "county" },
          ],
          rows: [{ geoid: "48005", receipts: 500, name: "Jane Doe" }],
          total: 1,
        };
      },
    });
    await act(async () => {
      render(<AgentPage client={mock.client} spec={restrictedFieldSpec} />);
    });
    await flushMicrotasks();

    const seeAllButton = await screen.findByRole("button", {
      name: /see all/i,
    });
    await act(async () => {
      fireEvent.click(seeAllButton);
    });
    await flushMicrotasks();

    // The restricted "name" column must not appear anywhere in the rendered
    // facet once expanded -- the same guarantee the initial (truncated) fetch
    // gives. If gating were skipped for the requery path, "Jane Doe" would
    // render here; the row's fallback (geoid) rendering instead is the proof
    // the column was actually stripped, not merely that nothing crashed.
    expect(screen.queryByText("Jane Doe")).toBeNull();
    expect(screen.queryByText("48005")).not.toBeNull();
  });

  it("hides the See-all button once the facet's response is fully expanded", async () => {
    const mock = makeSeeAllClient({
      entitlement: "staff",
      requeryRowCount: 12,
    });
    await act(async () => {
      render(<AgentPage client={mock.client} spec={restrictedFieldSpec} />);
    });
    await flushMicrotasks();

    const seeAllButton = await screen.findByRole("button", {
      name: /see all/i,
    });
    await act(async () => {
      fireEvent.click(seeAllButton);
    });
    await flushMicrotasks();

    expect(screen.queryByRole("button", { name: /see all/i })).toBeNull();
  });

  it("drops a facet's expanded ('See all') result on a client swap, not just on new requeries", async () => {
    const first = makeSeeAllClient({
      entitlement: "staff",
      requeryRowCount: 12,
    });
    const second = makeMockClient({
      entitlement: "staff",
      registry: makeRegistry(),
      deferReady: true,
    });

    let view!: ReturnType<typeof render>;
    await act(async () => {
      view = render(
        <AgentPage client={first.client} spec={restrictedFieldSpec} />,
      );
    });
    await flushMicrotasks();

    const seeAllButton = await screen.findByRole("button", {
      name: /see all/i,
    });
    await act(async () => {
      fireEvent.click(seeAllButton);
    });
    await flushMicrotasks();
    // Fully expanded (12 of 12): the See-all button is gone, per the earlier
    // "hides the See-all button" test above.
    expect(screen.queryByRole("button", { name: /see all/i })).toBeNull();

    // Swap clients. If the client-A expansion silently survived the swap
    // (the same class of staleness the initial fetch guards against), the
    // facet would still show all 12 rows and no
    // See-all button here -- data attributable to client A's requery,
    // rendered under client B's page.
    await act(async () => {
      view.rerender(
        <AgentPage client={second.client} spec={restrictedFieldSpec} />,
      );
    });
    await flushMicrotasks();

    // Second client's registry/capabilities are still pending (deferReady),
    // so the datasets-fetch effect has not re-run either. Without clearing
    // `responses`, the facet fell back to client A's original TRUNCATED
    // response (2 of 12) because `responses` itself wasn't cleared on swap -- the See-all button
    // reappearing was the (incomplete) proof that only the EXPANSION was
    // cleared. Now `responses` is cleared too, so the facet has nothing
    // to fall back to and shows its Loading fallback instead -- the complete
    // proof that ALL of client A's facet data (expansion AND base response)
    // was cleared, not just the expansion.
    expect(await screen.findByText("Loading Top donors...")).not.toBeNull();
    expect(screen.queryByRole("button", { name: /see all/i })).toBeNull();
  });
});

describe("AgentPage responses staleness on client swap", () => {
  // Deliberately does NOT exercise the map section: ChoroplethMap renders real
  // OpenLayers (canvas/ResizeObserver), which this repo's jsdom test setup has
  // no polyfill for (confirmed: every other test in this file leaves
  // `features` perpetually unresolved rather than rendering it for real). The
  // fix applies the identical two-line reset to `responses` and `features` in
  // the same effect (AgentPage.tsx:114-117+), so this test's facet-level proof
  // that `responses` is cleared on swap exercises the same code path that also
  // clears `features` -- this leaves a map-specific coverage gap that is
  // accepted rather than fixed here.
  const facetSpec: AgentPageSpec = {
    id: "agent-page-3",
    title: "Rep. Talarico",
    entity: { geoid: "H2TX35123", name: "James Talarico", kind: "candidate" },
    geography: { level: "county", vintage: "2024" },
    geometryKind: "seat-box",
    datasets: [
      {
        id: "donors",
        title: "Top donors",
        query: {
          select: [
            { field: "committee.total_receipts", agg: "sum", as: "receipts" },
          ],
          geography: { level: "county", vintage: "2024" },
          grain: [],
        },
      },
    ],
    map: { datasetId: "donors", basemap: "osm" },
    facets: [{ id: "facet-donors", title: "Top donors", datasetId: "donors" }],
  };

  function sampleResponse(): QueryResponse {
    return {
      columns: [
        { key: "geoid", type: "geoid", level: "county" },
        { key: "receipts", type: "money", level: "county" },
      ],
      rows: [{ geoid: "48001", receipts: 500 }],
      total: 1,
    };
  }

  it("clears the facet section to its Loading fallback on a client swap, not client A's stale rows", async () => {
    const a = makeMockClient({
      entitlement: "staff",
      queryResponse: () => sampleResponse(),
    });
    const b = makeMockClient({ entitlement: "public", deferReady: true });

    let view!: ReturnType<typeof render>;
    await act(async () => {
      view = render(<AgentPage client={a.client} spec={facetSpec} />);
    });
    await flushMicrotasks();

    // Client A resolved: the facet renders real content, not the loading
    // fallback -- confirms the test setup actually exercises the "has data"
    // state the swap needs to clear (a false positive if this assertion were
    // skipped: the swap assertion below would trivially pass even unfixed,
    // because the page never had anything to leak in the first place).
    expect(screen.queryByText("Loading Top donors...")).toBeNull();
    expect(screen.getByText("48001")).not.toBeNull();

    // Swap to B, whose registry/capabilities are still pending (deferReady) --
    // B's own data-fetch effect cannot start until registryReady flips back to
    // true for B. Pre-fix, `responses` was never reset here, so A's rows kept
    // rendering (re-gated through A's still-current `capabilities`) through
    // this entire window.
    await act(async () => {
      view.rerender(<AgentPage client={b.client} spec={facetSpec} />);
    });
    await flushMicrotasks();

    // Race closed: the facet falls back to Loading, not A's stale rows
    // -- the observable proof `responses` was actually cleared, not merely
    // that nothing crashed.
    expect(screen.getByText("Loading Top donors...")).not.toBeNull();
    expect(screen.queryByText("48001")).toBeNull();
  });
});

describe("AgentPage timeline facets", () => {
  const timelineSpec: AgentPageSpec = {
    id: "agent-page-4",
    title: "Rep. Talarico",
    entity: { geoid: "H2TX35123", name: "James Talarico", kind: "candidate" },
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
    ],
    map: { datasetId: "map", basemap: "osm" },
    facets: [
      {
        id: "events",
        title: "Event timeline",
        kind: "timeline",
        temporalRef: { event: "11111111-1111-1111-1111-111111111111" },
      },
    ],
  };

  // Deliberately does NOT render ResultTimelineChart to completion: it uses
  // real echarts, which crashes on dispose in this repo's jsdom test setup
  // (zrender's canvas Layer calls `ctx.clearRect` on a context jsdom does
  // not provide without a native canvas backend -- confirmed by direct
  // reproduction, same class of toolchain gap as ChoroplethMap/OpenLayers'
  // ResizeObserver gap). Instead,
  // these tests use the exact call-tracking pattern the file's own
  // client-swap race block above already uses for query()/features(): assert
  // *whether/which* temporalWindow() request was issued, via
  // MockClient.temporalWindowCalls, never letting the facet actually
  // resolve so ResultTimelineChart never mounts.
  it("fetches temporalWindow() with the facet's own temporalRef once registryReady", async () => {
    const a = makeMockClient({ entitlement: "staff" });

    await act(async () => {
      render(<AgentPage client={a.client} spec={timelineSpec} />);
    });
    await flushMicrotasks();

    expect(a.temporalWindowCalls).toEqual([
      { event: "11111111-1111-1111-1111-111111111111" },
    ]);
    // Never resolved (no temporalWindowResponse option) -- the facet is
    // still in its Loading fallback, ResultTimelineChart never mounts.
    expect(screen.getByText("Loading Event timeline...")).not.toBeNull();
  });

  it("does not fetch temporalWindow() against a newly-swapped client until ITS OWN capabilities resolve (mirrors the client-swap race guard for the new fetch path)", async () => {
    const a = makeMockClient({ entitlement: "staff" });
    const b = makeMockClient({ entitlement: "public", deferReady: true });

    let view!: ReturnType<typeof render>;
    await act(async () => {
      view = render(<AgentPage client={a.client} spec={timelineSpec} />);
    });
    await flushMicrotasks();

    expect(a.temporalWindowCalls.length).toBeGreaterThan(0);
    expect(b.temporalWindowCalls.length).toBe(0);

    // Swap to B, whose registry/capabilities are still pending. Without the
    // registryReady/readyClientRef guard, a new fetch effect
    // could fire against B using A's still-captured gating state --
    // the identical race closed for query()/features(), now also closed
    // for temporalWindow() by reusing the SAME guard condition.
    await act(async () => {
      view.rerender(<AgentPage client={b.client} spec={timelineSpec} />);
    });
    await flushMicrotasks();

    expect(b.temporalWindowCalls.length).toBe(0);

    await act(async () => {
      b.markReady();
    });
    await flushMicrotasks();
    expect(b.temporalWindowCalls.length).toBeGreaterThan(0);
  });
});

describe("AgentPage soft-render threading", () => {
  // A registry with only a bucketed field, so softRenderByDataset's per-
  // dataset join (AgentPage.tsx) has exactly one candidate to find -- a
  // regression in that threading (wrong dataset keyed, or the
  // `(datasetId && softRenderByDataset[datasetId]) || []` idiom silently
  // dropping the key) would otherwise go uncaught, since spec.ts's/topN.ts's
  // own tests only exercise softRenderResponseKeys/topNRows directly, never
  // through this component's wiring.
  const bucketedRegistry: Registry = {
    vocabularyVersion: "civic-ontology/1.x",
    fields: [
      {
        id: "committee.small_donor_count",
        label: "Small donor count",
        type: "count",
        aggregations: ["sum"],
        levels: ["county"],
        vintages: ["2024"],
        temporal: "cycle",
        suppressionClass: "bucketed",
        provenance: "mock",
      },
    ],
    dimensions: [],
  };

  const bucketedSpec: AgentPageSpec = {
    id: "agent-page-5",
    title: "Rep. Talarico",
    entity: { geoid: "H2TX35123", name: "James Talarico", kind: "candidate" },
    geography: { level: "county", vintage: "2024" },
    geometryKind: "seat-box",
    datasets: [
      {
        id: "donors",
        title: "Small donors",
        query: {
          select: [
            {
              field: "committee.small_donor_count",
              agg: "sum",
              as: "receipts",
            },
          ],
          geography: { level: "county", vintage: "2024" },
          grain: [],
        },
      },
    ],
    map: { datasetId: "donors", basemap: "osm" },
    facets: [
      { id: "facet-donors", title: "Small donors", datasetId: "donors" },
    ],
  };

  it("marks a bucketed-field facet value with the soft-render ≈ prefix", async () => {
    const mock = makeMockClient({
      entitlement: "public",
      registry: bucketedRegistry,
      queryResponse: () => ({
        columns: [
          { key: "geoid", type: "geoid", level: "county" },
          { key: "receipts", type: "count", level: "county" },
        ],
        rows: [{ geoid: "48001", receipts: 500 }],
        total: 1,
      }),
    });

    await act(async () => {
      render(<AgentPage client={mock.client} spec={bucketedSpec} />);
    });
    await flushMicrotasks();

    expect(await screen.findByText("≈ 500")).not.toBeNull();
  });

  it("does not mark a public-field facet value with the soft-render prefix", async () => {
    const publicSpec: AgentPageSpec = {
      ...bucketedSpec,
      id: "agent-page-6",
      datasets: [
        {
          id: "donors",
          title: "Receipts",
          query: {
            select: [
              {
                field: "committee.total_receipts",
                agg: "sum",
                as: "receipts",
              },
            ],
            geography: { level: "county", vintage: "2024" },
            grain: [],
          },
        },
      ],
    };
    const mock = makeMockClient({
      entitlement: "public",
      registry: makeRegistry(), // committee.total_receipts is "public" there
      queryResponse: () => ({
        columns: [
          { key: "geoid", type: "geoid", level: "county" },
          { key: "receipts", type: "money", level: "county" },
        ],
        rows: [{ geoid: "48001", receipts: 500 }],
        total: 1,
      }),
    });

    await act(async () => {
      render(<AgentPage client={mock.client} spec={publicSpec} />);
    });
    await flushMicrotasks();

    expect(await screen.findByText("500")).not.toBeNull();
    expect(screen.queryByText("≈ 500")).toBeNull();
  });
});

describe("AgentPage select-side restricted-field gating", () => {
  // makeRegistry() (testClient.ts) already declares committee.total_receipts
  // as "public" and committee.donor_name as "restricted" -- reused as-is,
  // not a new fixture.
  const mixedSelectSpec: AgentPageSpec = {
    id: "agent-page-96",
    title: "Rep. Talarico",
    entity: { geoid: "H2TX35123", name: "James Talarico", kind: "candidate" },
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
            { field: "committee.donor_name", agg: "value", as: "name" },
          ],
          geography: { level: "county", vintage: "2024" },
          grain: [],
          limit: 5,
        },
      },
    ],
    map: { datasetId: "map", basemap: "osm" },
    facets: [{ id: "facet-donors", title: "Top donors", datasetId: "donors" }],
  };

  // A dataset whose ENTIRE select is restricted -- nothing non-restricted
  // survives for a public viewer, the empty-select skip-dispatch case.
  const allRestrictedSpec: AgentPageSpec = {
    ...mixedSelectSpec,
    id: "agent-page-96b",
    datasets: [
      mixedSelectSpec.datasets[0] as AgentPageSpec["datasets"][number],
      {
        id: "donors",
        title: "Top donors",
        query: {
          select: [{ field: "committee.donor_name", agg: "value", as: "name" }],
          geography: { level: "county", vintage: "2024" },
          grain: [],
        },
      },
    ],
  };

  function sampleResponse(): QueryResponse {
    return {
      columns: [
        { key: "geoid", type: "geoid", level: "county" },
        { key: "receipts", type: "money", level: "county" },
      ],
      rows: [{ geoid: "48001", receipts: 500 }],
      total: 1,
    };
  }

  it("strips a restricted select entry from the initial fetch for a public viewer, so it never reaches the wire", async () => {
    const mock = makeMockClient({
      entitlement: "public",
      registry: makeRegistry(),
      queryResponse: () => sampleResponse(),
    });

    await act(async () => {
      render(<AgentPage client={mock.client} spec={mixedSelectSpec} />);
    });
    await flushMicrotasks();

    // Both datasets ("map", "donors") have a surviving non-restricted field
    // after stripping, so both are dispatched, in `spec.datasets` order --
    // positional, not content-based, identification: once donor_name is
    // stripped, the "donors" call's select is structurally IDENTICAL to the
    // "map" call's (both become just `[{field: committee.total_receipts}]`),
    // so a content-based `.find()` predicate cannot distinguish them and
    // would pass trivially even if stripping only ever touched "map" (caught
    // this during the fails-on-revert check -- the first draft of this test
    // used such a predicate and passed even without the real fix).
    expect(mock.queryCalls.length).toBe(2);
    const donorsCall = mock.queryCalls[1];
    // The restricted field's reference must not appear in the dispatched
    // select at all -- not just be absent from the rendered/exported output.
    expect(
      donorsCall?.select.some(
        (s) => s.field === "committee.donor_name" || s.field === "donor_name",
      ),
    ).toBe(false);
    expect(
      donorsCall?.select.some((s) => s.field === "committee.total_receipts"),
    ).toBe(true);
  });

  it("keeps the full select unchanged for an entitled (staff) viewer", async () => {
    const mock = makeMockClient({
      entitlement: "staff",
      registry: makeRegistry(),
      queryResponse: () => sampleResponse(),
    });

    await act(async () => {
      render(<AgentPage client={mock.client} spec={mixedSelectSpec} />);
    });
    await flushMicrotasks();

    const donorsCall = mock.queryCalls.find((call) =>
      call.select.some((s) => s.field === "committee.donor_name"),
    );
    expect(donorsCall).toBeDefined();
  });

  it("skips dispatching a dataset whose entire select is restricted, for a public viewer", async () => {
    const mock = makeMockClient({
      entitlement: "public",
      registry: makeRegistry(),
      queryResponse: () => sampleResponse(),
    });

    await act(async () => {
      render(<AgentPage client={mock.client} spec={allRestrictedSpec} />);
    });
    await flushMicrotasks();

    // Only the map dataset's query fires; "donors" (entirely restricted for
    // this viewer) is never dispatched at all.
    expect(mock.queryCalls.length).toBe(1);
    expect(mock.queryCalls[0]?.select.some((s) => s.as === "receipts")).toBe(
      true,
    );
    // The facet has nothing to show for this viewer -- stays on its existing
    // Loading fallback, not a new or different UI state.
    expect(screen.getByText("Loading Top donors...")).not.toBeNull();
  });

  it("strips a restricted select entry from the See-all requery too, same as the initial fetch (parity with the where-side fix)", async () => {
    const calls: QuerySpec[] = [];
    const mock = makeMockClient({
      entitlement: "public",
      registry: makeRegistry(),
      queryResponse: (spec: QuerySpec) => {
        calls.push(spec);
        return { ...sampleResponse(), total: 12 };
      },
    });

    await act(async () => {
      render(<AgentPage client={mock.client} spec={mixedSelectSpec} />);
    });
    await flushMicrotasks();

    const seeAllButton = await screen.findByRole("button", {
      name: /see all/i,
    });
    await act(async () => {
      fireEvent.click(seeAllButton);
    });
    await flushMicrotasks();

    const requery = calls[calls.length - 1];
    expect(requery).toBeDefined();
    expect(
      requery?.select.some(
        (s) => s.field === "committee.donor_name" || s.field === "donor_name",
      ),
    ).toBe(false);
  });
});
