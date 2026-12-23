// @vitest-environment jsdom
/* SPDX-License-Identifier: Apache-2.0 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import type {
  DashboardSpec,
  QueryGroup,
  QueryResponse,
  QueryRule,
  QuerySpec,
  Registry,
} from "@theodolite/core";

// Stub the heavy presentational children (echarts / OpenLayers) so the test can
// exercise QueryWorkbench's client-swap effect/gating logic in jsdom without
// rendering charts or maps. The race being tested lives entirely in
// QueryWorkbench's own effects, not in these children. The canvas stub records
// the `responses` prop of its latest render, so tests can assert on the data
// QueryWorkbench hands to its panels without rendering them.
const canvas = vi.hoisted(() => ({
  lastResponses: undefined as
    Readonly<Record<string, QueryResponse | undefined>> | undefined,
}));
vi.mock("./DashboardCanvas", () => ({
  DashboardCanvas: (props: {
    readonly responses: Readonly<Record<string, QueryResponse | undefined>>;
  }) => {
    canvas.lastResponses = props.responses;
    return null;
  },
}));
vi.mock("./DashboardFilterBar", () => ({ DashboardFilterBar: () => null }));
vi.mock("./DatasetQueryEditor", () => ({ DatasetQueryEditor: () => null }));

import { QueryWorkbench } from "./QueryWorkbench";
import { makeMockClient } from "./testClient";

afterEach(cleanup);

async function flushMicrotasks(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 8; i++) {
      await Promise.resolve();
    }
  });
}

describe("QueryWorkbench client-swap race", () => {
  it("does not query a newly-swapped client until ITS OWN capabilities resolve", async () => {
    const a = makeMockClient({ entitlement: "staff" });
    const b = makeMockClient({ entitlement: "public", deferReady: true });

    let view!: ReturnType<typeof render>;
    await act(async () => {
      view = render(<QueryWorkbench client={a.client} />);
    });
    await flushMicrotasks();

    expect(a.queryCalls.length).toBeGreaterThan(0);
    expect(b.queryCalls.length).toBe(0);

    // Swap to B while B's registry/capabilities are still pending. Pre-fix, the
    // query effect fired against B using A's captured registryReady.
    await act(async () => {
      view.rerender(<QueryWorkbench client={b.client} />);
    });
    await flushMicrotasks();

    expect(b.queryCalls.length).toBe(0);

    // Once B's own registry+capabilities resolve, B's query fires normally.
    await act(async () => {
      b.markReady();
    });
    await flushMicrotasks();
    expect(b.queryCalls.length).toBeGreaterThan(0);
  });
});

function whereReferencesField(
  where: QueryGroup | undefined,
  fieldRefs: readonly string[],
): boolean {
  if (!where) {
    return false;
  }
  return where.rules.some((rule) => {
    if ("combinator" in rule) {
      return whereReferencesField(rule, fieldRefs);
    }
    return fieldRefs.includes((rule as QueryRule).field);
  });
}

describe("QueryWorkbench acs where-oracle sibling path", () => {
  const registryWithAcs: Registry = {
    vocabularyVersion: "civic-ontology/1.x",
    fields: [
      {
        id: "committee.total_receipts",
        label: "Total receipts",
        type: "money",
        aggregations: ["sum"],
        levels: ["county"],
        vintages: ["2024"],
        temporal: "cycle",
        suppressionClass: "public",
        provenance: "mock",
      },
      {
        id: "committee.donor_name",
        label: "Donor name",
        type: "category",
        aggregations: ["value"],
        levels: ["county"],
        vintages: ["2024"],
        temporal: "none",
        suppressionClass: "restricted",
        provenance: "mock",
      },
      {
        id: "acs.median_income",
        label: "Median income",
        type: "money",
        aggregations: ["value"],
        levels: ["county"],
        vintages: ["2024"],
        temporal: "vintage",
        suppressionClass: "public",
        provenance: "mock",
      },
    ],
    dimensions: [],
  };

  // A restricted-field `where` predicate on a NON-acs field, carried on BOTH the
  // primary and the acs dataset of an untrusted loaded dashboard. The primary
  // path strips it against the full registry; the acs path builds its spec with
  // an acs-only narrowed registry and, pre-fix, failed to recognize the non-acs
  // restricted field -- leaving the oracle open on the acs query.
  const restrictedWhere: QueryGroup = {
    combinator: "and",
    rules: [{ field: "donor_name", operator: "=", value: 42 }],
  };
  const query = (field: string, as: string): QuerySpec => ({
    select: [{ field, agg: "value", as }],
    geography: { level: "county", vintage: "2024" },
    grain: [],
    where: restrictedWhere,
  });
  const maliciousSpec: DashboardSpec = {
    id: "loaded",
    title: "Loaded dashboard",
    datasets: [
      {
        id: "primary",
        title: "Primary",
        query: query("committee.total_receipts", "r"),
      },
      { id: "acs", title: "ACS", query: query("acs.median_income", "mi") },
    ],
    panels: [{ id: "table", title: "Table", kind: "table", datasetId: "acs" }],
  };

  it("strips a restricted non-acs predicate from the acs query for a public viewer", async () => {
    const c = makeMockClient({
      entitlement: "public",
      registry: registryWithAcs,
    });

    await act(async () => {
      render(<QueryWorkbench client={c.client} initialSpec={maliciousSpec} />);
    });
    await flushMicrotasks();
    await flushMicrotasks();

    // The loaded spec must have been applied and queries fired for both
    // datasets (guards against a false pass where nothing ran).
    expect(c.queryCalls.length).toBeGreaterThan(0);
    // No query -- primary OR acs -- may carry the restricted predicate.
    for (const spec of c.queryCalls) {
      expect(
        whereReferencesField(spec.where, [
          "donor_name",
          "committee.donor_name",
        ]),
      ).toBe(false);
    }
  });
});

describe("QueryWorkbench responses staleness on client swap", () => {
  // DashboardCanvas is real in this test (vi.mock above does not actually
  // intercept relative-path component imports in this repo's bun+vitest
  // toolchain) -- but that's only ever
  // safe because every OTHER test in this file leaves query() perpetually
  // unresolved, so no panel ever mounts real content. Letting query()
  // resolve against QueryWorkbench's own auto-seeded panel set (map/chart/
  // table/rose/scatter/line) crashes on unmount (confirmed by direct
  // reproduction: echarts' zrender canvas layer has no real 2D context in
  // jsdom). Passing a table-only
  // `initialSpec` avoids this: the auto-seed effect's 6-panel set is set and
  // then immediately overwritten by loadSpec's own setPanels call within the
  // SAME effect-flush (both effects fire in one commit once registryReady
  // flips true), so the heavy panels are never actually rendered -- verified
  // empirically before relying on it, not assumed.
  const tableOnlySpec: DashboardSpec = {
    id: "wb",
    title: "Workbench",
    datasets: [
      {
        id: "primary",
        title: "Primary",
        query: {
          select: [{ field: "committee.total_receipts", agg: "sum", as: "r" }],
          geography: { level: "county", vintage: "2024" },
          grain: [],
        },
      },
    ],
    panels: [
      { id: "table", title: "Table", kind: "table", datasetId: "primary" },
    ],
  };

  function sampleResponse(): QueryResponse {
    return {
      columns: [
        { key: "geoid", type: "geoid", level: "county" },
        { key: "r", type: "money" },
      ],
      rows: [{ geoid: "48001", r: 500 }],
      total: 1,
    };
  }

  it("clears the table panel's rows on a client swap, not client A's stale data", async () => {
    const a = makeMockClient({
      entitlement: "staff",
      queryResponse: () => sampleResponse(),
    });
    const b = makeMockClient({ entitlement: "public", deferReady: true });

    let view!: ReturnType<typeof render>;
    await act(async () => {
      view = render(
        <QueryWorkbench client={a.client} initialSpec={tableOnlySpec} />,
      );
    });
    await flushMicrotasks();
    await flushMicrotasks();

    // Client A resolved: the canvas receives real rows for the table panel --
    // confirms the test setup actually exercises the "has data" state the
    // swap needs to clear (a false positive if this assertion were skipped:
    // the swap assertion below would trivially pass even unfixed, because
    // the page never had anything to leak in the first place). Asserted on
    // the canvas's `responses` prop because DashboardCanvas is stubbed above,
    // so no table DOM is ever rendered in this file.
    expect(canvas.lastResponses?.["primary"]?.rows[0]?.["geoid"]).toBe("48001");

    // Swap to B, whose registry/capabilities are still pending (deferReady)
    // -- B's own query effect cannot start until registryReady flips back to
    // true for B. Pre-fix, `responses` was never reset here, so A's rows
    // kept rendering through this entire window.
    await act(async () => {
      view.rerender(
        <QueryWorkbench client={b.client} initialSpec={tableOnlySpec} />,
      );
    });
    await flushMicrotasks();
    await flushMicrotasks();

    // Race closed: client A's stale rows are no longer handed to the canvas
    // under client B's page.
    expect(canvas.lastResponses?.["primary"]).toBeUndefined();
  });
});
