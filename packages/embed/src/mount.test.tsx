// @vitest-environment jsdom
/* SPDX-License-Identifier: Apache-2.0 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, within } from "@testing-library/react";
import type {
  AgentPageSpec,
  DashboardSpec,
  DataSourceClientLike,
} from "@theodolite/core";
import { DataSourceClient } from "@theodolite/core";
import { mount, resolveClient, setDataSourceClientFactory } from "./mount";

afterEach(() => {
  cleanup();
  setDataSourceClientFactory(undefined);
  vi.unstubAllGlobals();
});

/**
 * The URL-only tests below let mount() build its default client from a bare
 * URL string, so global.fetch is stubbed to make the client's
 * registry()/capabilities() calls fail fast and predictably rather than
 * hitting real network. Assertions only need the SYNCHRONOUS initial-render
 * output (facet titles, entity name, query-builder chrome), which does not
 * depend on any fetch resolving.
 */
function stubFetchRejected(): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.reject(new Error("mount.test.tsx: no real network"))),
  );
}

/** A host-injected client whose calls never settle and are observable. */
function makeStubClient(): DataSourceClientLike & {
  readonly registry: ReturnType<typeof vi.fn>;
} {
  const pending = () => new Promise<never>(() => undefined);
  return {
    baseUrl: "http://injected.invalid/api",
    authToken: undefined,
    registry: vi.fn(pending),
    capabilities: vi.fn(pending),
    query: vi.fn(pending),
    tileUrl: () => "http://injected.invalid/tiles/0/0/0.mvt",
    features: vi.fn(pending),
    temporalWindow: vi.fn(pending),
  };
}

const query = {
  select: [{ field: "contributions.amount", agg: "sum", as: "amount" }],
  geography: { level: "county", vintage: "2024" },
  grain: [],
};

const agentPageSpec: AgentPageSpec = {
  id: "agent-page-1",
  title: "Rep. Talarico",
  entity: { geoid: "H2TX35123", name: "James Talarico", kind: "candidate" },
  geography: { level: "county", vintage: "2024" },
  datasets: [
    { id: "map", title: "Contributions by county", query },
    { id: "donors", title: "Top donors", query },
  ],
  map: { datasetId: "map", basemap: "osm" },
  facets: [{ id: "donors", title: "Top donors", datasetId: "donors" }],
};

const dashboardSpec: DashboardSpec = {
  id: "dash-1",
  title: "Free-form dashboard",
  datasets: [{ id: "map", title: "Contributions by county", query }],
  panels: [
    {
      id: "p1",
      title: "Contributions",
      kind: "map",
      datasetId: "map",
      layout: { x: 0, y: 0, w: 6, h: 4 },
    },
  ],
};

describe("mount", () => {
  it("renders AgentPage when agentPageSpec is provided", async () => {
    stubFetchRejected();
    const el = document.createElement("div");
    document.body.appendChild(el);

    let unmount!: () => void;
    act(() => {
      unmount = mount(el, {
        dataSourceUrl: "http://fake.invalid/api/",
        agentPageSpec,
      });
    });

    // AgentPage's own signature output: entity name + facet title, both
    // present on the very first render regardless of any fetch outcome.
    expect(within(el).getByText("James Talarico")).toBeTruthy();
    expect(within(el).getByText("Top donors")).toBeTruthy();

    unmount();
  });

  it("renders QueryWorkbench when only dashboardSpec is provided", async () => {
    stubFetchRejected();
    const el = document.createElement("div");
    document.body.appendChild(el);

    let unmount!: () => void;
    act(() => {
      unmount = mount(el, {
        dataSourceUrl: "http://fake.invalid/api/",
        dashboardSpec,
      });
    });

    // QueryWorkbench never renders an AgentPage-only marker (entity name);
    // its absence guards against rendering AgentPage for the dashboard shape.
    expect(within(el).queryByText("James Talarico")).toBeNull();

    unmount();
  });

  it("renders QueryWorkbench (blank workbench, the default) when neither spec is provided", async () => {
    stubFetchRejected();
    const el = document.createElement("div");
    document.body.appendChild(el);

    let unmount!: () => void;
    act(() => {
      unmount = mount(el, { dataSourceUrl: "http://fake.invalid/api/" });
    });

    expect(within(el).queryByText("James Talarico")).toBeNull();

    unmount();
  });

  it("prefers agentPageSpec over dashboardSpec when both are provided (documented precedence)", async () => {
    stubFetchRejected();
    const el = document.createElement("div");
    document.body.appendChild(el);

    let unmount!: () => void;
    act(() => {
      unmount = mount(el, {
        dataSourceUrl: "http://fake.invalid/api/",
        agentPageSpec,
        dashboardSpec,
      });
    });

    expect(within(el).getByText("James Talarico")).toBeTruthy();

    unmount();
  });

  it("renders against a host-injected client without touching the network", async () => {
    const fetchSpy = vi.fn(() =>
      Promise.reject(new Error("mount.test.tsx: no real network")),
    );
    vi.stubGlobal("fetch", fetchSpy);
    const client = makeStubClient();
    const el = document.createElement("div");
    document.body.appendChild(el);

    let unmount!: () => void;
    act(() => {
      unmount = mount(el, { client, agentPageSpec });
    });

    expect(within(el).getByText("James Talarico")).toBeTruthy();
    expect(client.registry).toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();

    unmount();
  });
});

describe("resolveClient", () => {
  it("returns an injected client as-is, ignoring dataSourceUrl", () => {
    const client = makeStubClient();
    expect(
      resolveClient({ client, dataSourceUrl: "http://ignored.invalid/" }),
    ).toBe(client);
  });

  it("builds the plain contract client from dataSourceUrl by default", () => {
    const client = resolveClient({
      dataSourceUrl: "http://fake.invalid/api/",
      authToken: "t",
    });
    expect(client).toBeInstanceOf(DataSourceClient);
    expect(client.baseUrl).toBe("http://fake.invalid/api");
    expect(client.authToken).toBe("t");
  });

  it("uses the module-level factory set by the host", () => {
    const injected = makeStubClient();
    const factory = vi.fn(() => injected);
    setDataSourceClientFactory(factory);

    expect(
      resolveClient({
        dataSourceUrl: "http://host.invalid/api",
        authToken: "t",
      }),
    ).toBe(injected);
    expect(factory).toHaveBeenCalledWith("http://host.invalid/api", "t");
  });

  it("prefers a per-call createClient over the module-level factory", () => {
    const moduleLevel = vi.fn(() => makeStubClient());
    const perCall = makeStubClient();
    setDataSourceClientFactory(moduleLevel);

    expect(
      resolveClient({
        dataSourceUrl: "http://host.invalid/api",
        createClient: () => perCall,
      }),
    ).toBe(perCall);
    expect(moduleLevel).not.toHaveBeenCalled();
  });

  it("throws when neither client nor dataSourceUrl is provided", () => {
    expect(() => resolveClient({})).toThrow(/client.*dataSourceUrl/);
  });
});
