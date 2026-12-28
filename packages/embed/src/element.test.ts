/* SPDX-License-Identifier: Apache-2.0 */
import { describe, expect, it, vi } from "vitest";
import {
  defineTheodoliteDashboard,
  specsFromRawJson,
  THEODOLITE_DASHBOARD_TAG,
} from "./element";

describe("defineTheodoliteDashboard", () => {
  it("registers the custom element once", () => {
    class FakeHTMLElement {}
    const define = vi.fn();
    vi.stubGlobal("HTMLElement", FakeHTMLElement);
    vi.stubGlobal("customElements", {
      get: () => undefined,
      define,
    });
    defineTheodoliteDashboard();
    expect(define.mock.calls[0]?.[0]).toBe(THEODOLITE_DASHBOARD_TAG);
    vi.unstubAllGlobals();
  });
});

describe("specsFromRawJson", () => {
  const query = {
    select: [{ field: "contributions.amount", agg: "sum", as: "amount" }],
    geography: { level: "county", vintage: "2024" },
    grain: [],
  };

  const agentPageJson = {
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

  const dashboardJson = {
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

  it("returns both undefined for null (no attribute set)", () => {
    expect(specsFromRawJson(null)).toEqual({
      dashboardSpec: undefined,
      agentPageSpec: undefined,
      analyticalViewSpec: undefined,
    });
  });

  it("returns both undefined for malformed JSON", () => {
    expect(specsFromRawJson("{not valid json")).toEqual({
      dashboardSpec: undefined,
      agentPageSpec: undefined,
      analyticalViewSpec: undefined,
    });
  });

  it("returns both undefined for valid JSON matching neither shape", () => {
    expect(specsFromRawJson(JSON.stringify({ foo: "bar" }))).toEqual({
      dashboardSpec: undefined,
      agentPageSpec: undefined,
      analyticalViewSpec: undefined,
    });
  });

  it("resolves an AgentPageSpec-shaped payload to agentPageSpec, leaving dashboardSpec undefined", () => {
    const result = specsFromRawJson(JSON.stringify(agentPageJson));
    expect(result.dashboardSpec).toBeUndefined();
    expect(result.agentPageSpec).toBeDefined();
    expect(result.agentPageSpec?.id).toBe("agent-page-1");
    expect(result.agentPageSpec?.entity.geoid).toBe("H2TX35123");
  });

  it("resolves a DashboardSpec-shaped payload (the backend's actual agent-page shape today) to dashboardSpec, leaving agentPageSpec undefined", () => {
    const result = specsFromRawJson(JSON.stringify(dashboardJson));
    expect(result.agentPageSpec).toBeUndefined();
    expect(result.dashboardSpec).toBeDefined();
    expect(result.dashboardSpec?.id).toBe("dash-1");
  });

  it("prefers agentPageSpec when a payload satisfies both shapes' required fields (documented, tested precedence)", () => {
    const both = { ...agentPageJson, panels: dashboardJson.panels };
    const result = specsFromRawJson(JSON.stringify(both));
    expect(result.agentPageSpec).toBeDefined();
    expect(result.dashboardSpec).toBeUndefined();
    expect(result.analyticalViewSpec).toBeUndefined();
  });

  const analyticalViewJson = {
    id: "view-1",
    title: "Market analytical view",
    geography: { level: "county", vintage: "2024" },
    dataset: { id: "acs", title: "ACS", query },
    vizKinds: ["map", "chart", "table", "rose"],
    variables: [{ key: "amount", label: "Contributions" }],
  };

  it("resolves an AnalyticalViewSpec-shaped payload (vizKinds+variables, no entity/panels) to analyticalViewSpec only", () => {
    const result = specsFromRawJson(JSON.stringify(analyticalViewJson));
    expect(result.agentPageSpec).toBeUndefined();
    expect(result.dashboardSpec).toBeUndefined();
    expect(result.analyticalViewSpec).toBeDefined();
    expect(result.analyticalViewSpec?.id).toBe("view-1");
    expect(result.analyticalViewSpec?.vizKinds).toEqual([
      "map",
      "chart",
      "table",
      "rose",
    ]);
  });
});
