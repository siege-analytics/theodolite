/* SPDX-License-Identifier: Apache-2.0 */
import { describe, expect, it } from "vitest";
import type { AgentPageSpec } from "@theodolite/core";
import { agentPageFromUnknown } from "./agentPage";

const query = {
  select: [
    { field: "contributions.amount", agg: "sum", as: "contributions_amount" },
  ],
  geography: { level: "county", vintage: "2024" },
  grain: [],
  order: [{ field: "contributions_amount", direction: "desc" }],
  limit: 5,
};

function baseSpec(): Record<string, unknown> {
  return {
    id: "agent-page-1",
    title: "Rep. Talarico",
    entity: { geoid: "H2TX35123", name: "James Talarico", kind: "candidate" },
    geography: { level: "county", vintage: "2024" },
    geometryKind: "seat-box",
    datasets: [
      { id: "map", title: "Contributions by county", query },
      { id: "geographies", title: "Top geographies", query },
    ],
    map: { datasetId: "map", basemap: "osm" },
    facets: [{ id: "geo", title: "Geographies", datasetId: "geographies" }],
  };
}

describe("agentPageFromUnknown", () => {
  it("normalizes a well-formed spec, keeping entity, map, and facets", () => {
    const page = agentPageFromUnknown(baseSpec());
    expect(page).toBeDefined();
    const spec = page as AgentPageSpec;
    expect(spec.id).toBe("agent-page-1");
    expect(spec.entity).toEqual({
      geoid: "H2TX35123",
      name: "James Talarico",
      kind: "candidate",
    });
    expect(spec.geography).toEqual({ level: "county", vintage: "2024" });
    expect(spec.geometryKind).toBe("seat-box");
    expect(spec.map).toEqual({ datasetId: "map", basemap: "osm" });
    expect(spec.datasets.map((dataset) => dataset.id)).toEqual([
      "map",
      "geographies",
    ]);
    expect(spec.facets).toEqual([
      { id: "geo", title: "Geographies", datasetId: "geographies" },
    ]);
  });

  it("drops facets that reference a missing dataset", () => {
    const input = baseSpec();
    input["facets"] = [
      { id: "geo", title: "Geographies", datasetId: "geographies" },
      { id: "ghost", title: "Nowhere", datasetId: "does-not-exist" },
    ];
    const page = agentPageFromUnknown(input);
    expect(page?.facets.map((facet) => facet.id)).toEqual(["geo"]);
  });

  it("returns undefined when the map dataset does not resolve", () => {
    const input = baseSpec();
    input["map"] = { datasetId: "does-not-exist" };
    expect(agentPageFromUnknown(input)).toBeUndefined();
  });

  it("accepts a first-party same-origin basemap on the map", () => {
    const input = baseSpec();
    input["map"] = {
      datasetId: "map",
      basemap: { kind: "raster-xyz", url: "/basemap/{z}/{x}/{y}.png" },
    };
    const spec = agentPageFromUnknown(input) as AgentPageSpec;
    expect(spec.map.basemap).toEqual({
      kind: "raster-xyz",
      url: "/basemap/{z}/{x}/{y}.png",
    });
  });

  it("strips an external-URL basemap (keeps the map, drops the bad basemap)", () => {
    const input = baseSpec();
    input["map"] = {
      datasetId: "map",
      basemap: {
        kind: "raster-xyz",
        url: "https://tile.external/{z}/{x}/{y}.png",
      },
    };
    const spec = agentPageFromUnknown(input) as AgentPageSpec;
    expect(spec.map.datasetId).toBe("map");
    expect(spec.map.basemap).toBeUndefined();
  });

  it("returns undefined when no facet survives referential-integrity checks", () => {
    const input = baseSpec();
    input["facets"] = [
      { id: "ghost", title: "Nowhere", datasetId: "does-not-exist" },
    ];
    expect(agentPageFromUnknown(input)).toBeUndefined();
  });

  it("returns undefined when a dataset query is malformed", () => {
    const input = baseSpec();
    input["datasets"] = [
      { id: "map", title: "Broken", query: { select: [], geography: {} } },
    ];
    expect(agentPageFromUnknown(input)).toBeUndefined();
  });

  it("returns undefined when the entity has no geoid", () => {
    const input = baseSpec();
    input["entity"] = { name: "James Talarico" };
    expect(agentPageFromUnknown(input)).toBeUndefined();
  });

  it("omits optional entity/map fields that are absent", () => {
    const input = baseSpec();
    input["entity"] = { geoid: "H2TX35123" };
    input["geometryKind"] = "not-a-kind";
    input["map"] = { datasetId: "map" };
    const page = agentPageFromUnknown(input);
    expect(page?.entity).toEqual({ geoid: "H2TX35123" });
    expect(page?.map).toEqual({ datasetId: "map" });
    expect(page && "geometryKind" in page).toBe(false);
  });

  it("rejects a non-object", () => {
    expect(agentPageFromUnknown(null)).toBeUndefined();
    expect(agentPageFromUnknown("nope")).toBeUndefined();
  });

  it("returns undefined when id or title is missing", () => {
    const noId = baseSpec();
    delete noId["id"];
    expect(agentPageFromUnknown(noId)).toBeUndefined();
    const noTitle = baseSpec();
    delete noTitle["title"];
    expect(agentPageFromUnknown(noTitle)).toBeUndefined();
  });

  it("returns undefined when datasets is empty or absent", () => {
    const empty = baseSpec();
    empty["datasets"] = [];
    expect(agentPageFromUnknown(empty)).toBeUndefined();
    const absent = baseSpec();
    delete absent["datasets"];
    expect(agentPageFromUnknown(absent)).toBeUndefined();
  });

  it("returns undefined when top-level geography is malformed", () => {
    const input = baseSpec();
    input["geography"] = { level: "county" };
    expect(agentPageFromUnknown(input)).toBeUndefined();
  });

  it("drops an invalid map basemap while keeping a resolvable map", () => {
    const input = baseSpec();
    input["map"] = { datasetId: "map", basemap: "not-a-basemap" };
    const page = agentPageFromUnknown(input);
    expect(page?.map).toEqual({ datasetId: "map" });
  });

  describe('kind: "timeline" facets', () => {
    it("accepts a well-formed timeline facet with an event ref, needing no datasetId", () => {
      const input = baseSpec();
      input["facets"] = [
        {
          id: "events",
          title: "Event timeline",
          kind: "timeline",
          temporalRef: { event: "11111111-1111-1111-1111-111111111111" },
        },
      ];
      const page = agentPageFromUnknown(input);
      expect(page?.facets).toEqual([
        {
          id: "events",
          title: "Event timeline",
          kind: "timeline",
          temporalRef: { event: "11111111-1111-1111-1111-111111111111" },
        },
      ]);
    });

    it("accepts a well-formed timeline facet with a raw date+agents ref", () => {
      const input = baseSpec();
      input["facets"] = [
        {
          id: "events",
          title: "Event timeline",
          kind: "timeline",
          temporalRef: {
            date: "2026-01-15",
            windowPreDays: 0,
            windowPostDays: 180,
            agents: [{ kind: "candidate", fecId: "H1" }],
          },
        },
      ];
      const page = agentPageFromUnknown(input);
      expect(page?.facets[0]?.temporalRef).toEqual({
        date: "2026-01-15",
        windowPreDays: 0,
        windowPostDays: 180,
        agents: [{ kind: "candidate", fecId: "H1" }],
      });
    });

    it("drops a timeline facet with a malformed temporalRef (neither event nor date+agents)", () => {
      const input = baseSpec();
      input["facets"] = [
        {
          id: "events",
          title: "Event timeline",
          kind: "timeline",
          temporalRef: {},
        },
        { id: "geo", title: "Geographies", datasetId: "geographies" },
      ];
      const page = agentPageFromUnknown(input);
      expect(page?.facets.map((f) => f.id)).toEqual(["geo"]);
    });

    it("drops a timeline facet entirely missing temporalRef", () => {
      const input = baseSpec();
      input["facets"] = [
        { id: "events", title: "Event timeline", kind: "timeline" },
        { id: "geo", title: "Geographies", datasetId: "geographies" },
      ];
      const page = agentPageFromUnknown(input);
      expect(page?.facets.map((f) => f.id)).toEqual(["geo"]);
    });

    it("does not require datasetId to resolve for a timeline facet (no dataset reference at all)", () => {
      const input = baseSpec();
      input["facets"] = [
        {
          id: "events",
          title: "Event timeline",
          kind: "timeline",
          temporalRef: { event: "11111111-1111-1111-1111-111111111111" },
          datasetId: "does-not-exist",
        },
      ];
      const page = agentPageFromUnknown(input);
      // datasetId is simply ignored for a timeline facet -- not validated,
      // not carried through (the normalized shape has no datasetId field).
      expect(page?.facets[0]).toEqual({
        id: "events",
        title: "Event timeline",
        kind: "timeline",
        temporalRef: { event: "11111111-1111-1111-1111-111111111111" },
      });
    });

    it("a facet with no kind field still requires and validates datasetId exactly as before (regression check)", () => {
      const input = baseSpec();
      input["facets"] = [
        { id: "geo", title: "Geographies", datasetId: "geographies" },
      ];
      const page = agentPageFromUnknown(input);
      expect(page?.facets).toEqual([
        { id: "geo", title: "Geographies", datasetId: "geographies" },
      ]);
    });
  });
});
