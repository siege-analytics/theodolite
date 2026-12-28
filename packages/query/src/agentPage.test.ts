/* SPDX-License-Identifier: Apache-2.0 */
import { describe, expect, it } from "vitest";
import type {
  AgentMapSelectorSpec,
  AgentMapViewOptionSpec,
  AgentPageSpec,
  LayerSpec,
  MultiLayerMapSpec,
} from "@theodolite/core";
import { agentPageFromUnknown } from "./agentPage";
import { multiLayerMapSpecFromUnknown } from "./layerSpec";

// #41-style drift guard extended to the overlay specs: these key maps fail to
// COMPILE if a field is added to / removed from MultiLayerMapSpec or LayerSpec
// without updating them — the prompt to also wire it through
// multiLayerMapSpecFromUnknown / layerSpecFromUnknown (the untrusted-path
// validators) so a new field is not silently dropped (the #31 class).
const MULTI_LAYER_MAP_KEYS = {
  layers: true,
  basemap: true,
  basemapOptions: true,
  catchmentOptions: true,
  projectionCode: true,
} satisfies Record<keyof MultiLayerMapSpec, true>;
const LAYER_SPEC_KEYS = {
  id: true,
  label: true,
  kind: true,
  geojson: true,
  style: true,
  visible: true,
  legendSwatch: true,
  emptyNote: true,
  attribution: true,
} satisfies Record<keyof LayerSpec, true>;
void MULTI_LAYER_MAP_KEYS;
void LAYER_SPEC_KEYS;

// #41-style drift guard for the #81 mapSelector specs: these fail to COMPILE
// if a field is added to / removed from AgentMapSelectorSpec or
// AgentMapViewOptionSpec without updating mapSelectorFromUnknown (the untrusted
// validator) and the round-trip assertion below.
const MAP_SELECTOR_KEYS = {
  options: true,
  label: true,
  defaultOptionId: true,
} satisfies Record<keyof AgentMapSelectorSpec, true>;
const MAP_VIEW_OPTION_KEYS = {
  id: true,
  label: true,
  map: true,
} satisfies Record<keyof AgentMapViewOptionSpec, true>;

const samplePoint = {
  type: "Feature",
  geometry: { type: "Point", coordinates: [-97.7, 30.5] },
  properties: {},
};
const samplePolygon = {
  type: "Feature",
  geometry: {
    type: "Polygon",
    coordinates: [
      [
        [-97.8, 30.4],
        [-97.6, 30.4],
        [-97.6, 30.6],
        [-97.8, 30.6],
        [-97.8, 30.4],
      ],
    ],
  },
  properties: {},
};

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
    expect(page?.facets?.map((facet) => facet.id)).toEqual(["geo"]);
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
    expect(spec.map?.basemap).toEqual({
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
    expect(spec.map?.datasetId).toBe("map");
    expect(spec.map?.basemap).toBeUndefined();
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
      expect(page?.facets?.[0]?.temporalRef).toEqual({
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
      expect(page?.facets?.map((f) => f.id)).toEqual(["geo"]);
    });

    it("drops a timeline facet entirely missing temporalRef", () => {
      const input = baseSpec();
      input["facets"] = [
        { id: "events", title: "Event timeline", kind: "timeline" },
        { id: "geo", title: "Geographies", datasetId: "geographies" },
      ];
      const page = agentPageFromUnknown(input);
      expect(page?.facets?.map((f) => f.id)).toEqual(["geo"]);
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
      expect(page?.facets?.[0]).toEqual({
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

  describe("optional layers (vector-overlay) stage", () => {
    it("carries a well-formed layers block with its layers, basemap and projection", () => {
      const input = baseSpec();
      input["layers"] = {
        basemap: "none",
        projectionCode: "EPSG:5070",
        layers: [
          {
            id: "store",
            label: "Store",
            kind: "point",
            geojson: samplePoint,
            style: { fill: "#1A2D7A", pointRadius: 7 },
          },
          {
            id: "catchment",
            label: "Trade area (Huff)",
            kind: "polygon",
            geojson: samplePolygon,
            style: { stroke: "#1A2D7A", dashed: true },
            attribution: "StoreMinder Huff model",
            emptyNote: "no trade area derived yet",
          },
        ],
      };
      const page = agentPageFromUnknown(input);
      expect(page?.layers?.basemap).toBe("none");
      expect(page?.layers?.projectionCode).toBe("EPSG:5070");
      expect(page?.layers?.layers.map((l) => l.id)).toEqual([
        "store",
        "catchment",
      ]);
      expect(page?.layers?.layers[0]?.style).toEqual({
        fill: "#1A2D7A",
        pointRadius: 7,
      });
      expect(page?.layers?.layers[1]?.attribution).toBe(
        "StoreMinder Huff model",
      );
    });

    it("carries basemapOptions (the #59-C switcher set), keeping only same-origin options", () => {
      const spec = multiLayerMapSpecFromUnknown({
        layers: [{ id: "a", label: "A", kind: "point", geojson: samplePoint }],
        basemapOptions: [
          {
            label: "Streets",
            basemap: {
              kind: "vector-style",
              styleUrl: "/static/basemap/style.json",
            },
          },
          {
            label: "Relief",
            basemap: {
              kind: "raster-xyz",
              url: "/static/basemap/national/{z}/{x}/{y}.png",
            },
          },
          { label: "None", basemap: "none" },
          // Dropped: an EXTERNAL-host basemap (first-party /map rule) + a label-less entry.
          {
            label: "Satellite",
            basemap: {
              kind: "raster-xyz",
              url: "https://tiles.example.com/{z}/{x}/{y}.png",
            },
          },
          { basemap: "osm" },
        ],
      }) as MultiLayerMapSpec;
      expect(spec.basemapOptions?.map((o) => o.label)).toEqual([
        "Streets",
        "Relief",
        "None",
      ]);
      expect(spec.basemapOptions?.[1]?.basemap).toEqual({
        kind: "raster-xyz",
        url: "/static/basemap/national/{z}/{x}/{y}.png",
      });
    });

    it("carries catchmentOptions (the #59-C catchment selector), dropping ones that reference an absent layer", () => {
      const spec = multiLayerMapSpecFromUnknown({
        layers: [
          {
            id: "ring",
            label: "Point radius",
            kind: "polygon",
            geojson: samplePolygon,
          },
          {
            id: "arterial",
            label: "Arterial",
            kind: "line",
            geojson: samplePoint,
          },
        ],
        catchmentOptions: [
          { label: "Point radius", layerId: "ring" },
          { label: "Fronting arterial", layerId: "arterial" },
          // Dropped: references a layer id that does not exist, and a label-less entry.
          { label: "Drive-time", layerId: "no-such-layer" },
          { layerId: "ring" },
        ],
      }) as MultiLayerMapSpec;
      expect(spec.catchmentOptions).toEqual([
        { label: "Point radius", layerId: "ring" },
        { label: "Fronting arterial", layerId: "arterial" },
      ]);
    });

    it("works for a SINGLE catchment option (honest 1-of-1, no stacking)", () => {
      const spec = multiLayerMapSpecFromUnknown({
        layers: [
          {
            id: "ring",
            label: "Point radius",
            kind: "polygon",
            geojson: samplePolygon,
          },
        ],
        catchmentOptions: [{ label: "Point radius", layerId: "ring" }],
      }) as MultiLayerMapSpec;
      expect(spec.catchmentOptions).toEqual([
        { label: "Point radius", layerId: "ring" },
      ]);
    });

    it("omits basemapOptions entirely when none are valid (falls back to single basemap)", () => {
      const spec = multiLayerMapSpecFromUnknown({
        layers: [{ id: "a", label: "A", kind: "point", geojson: samplePoint }],
        basemap: "none",
        basemapOptions: [
          { basemap: "osm" },
          "nope",
          { label: "x", basemap: "bad" },
        ],
      }) as MultiLayerMapSpec;
      expect(spec.basemapOptions).toBeUndefined();
      expect(spec.basemap).toBe("none");
    });

    it("renders the page WITHOUT an overlay when layers is absent (choropleth-only path unchanged)", () => {
      const page = agentPageFromUnknown(baseSpec());
      expect(page).toBeDefined();
      expect(page?.layers).toBeUndefined();
    });

    it("drops a malformed layers block but STILL returns the page (non-fatal)", () => {
      const input = baseSpec();
      input["layers"] = { layers: "not-an-array" };
      const page = agentPageFromUnknown(input);
      expect(page).toBeDefined();
      expect(page?.layers).toBeUndefined();
    });

    it("drops only the invalid layers, keeping the valid ones", () => {
      const input = baseSpec();
      input["layers"] = {
        layers: [
          { id: "ok", label: "OK", kind: "point", geojson: samplePoint },
          {
            id: "bad-kind",
            label: "Bad",
            kind: "heatmap",
            geojson: samplePoint,
          },
          { id: "no-geojson", label: "No geo", kind: "point" },
          { label: "No id", kind: "point", geojson: samplePoint },
          { id: "prim-geojson", label: "Prim", kind: "point", geojson: 5 },
        ],
      };
      const page = agentPageFromUnknown(input);
      expect(page?.layers?.layers.map((l) => l.id)).toEqual(["ok"]);
    });

    it("yields no overlay when every layer is invalid (empty survivor set)", () => {
      const input = baseSpec();
      input["layers"] = {
        layers: [
          { id: "bad", label: "Bad", kind: "nope", geojson: samplePoint },
        ],
      };
      expect(agentPageFromUnknown(input)?.layers).toBeUndefined();
    });
  });

  describe("overlay-only page (optional map/facets)", () => {
    function overlayOnlySpec(): Record<string, unknown> {
      // No datasets / map / facets -- only an entity, geography and a layers
      // stage. The shape the storeminder market map uses while its demographics
      // choropleth is still a fast-follow.
      return {
        id: "market-map",
        title: "Market analytical map",
        entity: { geoid: "48491", name: "Store", kind: "store" },
        geography: { level: "tract", vintage: "2022" },
        layers: {
          basemap: "none",
          layers: [
            {
              id: "store",
              label: "Store",
              kind: "point",
              geojson: samplePoint,
            },
            {
              id: "trade_area",
              label: "Trade area (arterial)",
              kind: "polygon",
              geojson: samplePolygon,
            },
          ],
        },
      };
    }

    it("validates with only a layers stage (no datasets, map, or facets)", () => {
      const page = agentPageFromUnknown(overlayOnlySpec());
      expect(page).toBeDefined();
      expect(page?.map).toBeUndefined();
      expect(page?.facets).toEqual([]);
      expect(page?.datasets).toEqual([]);
      expect(page?.layers?.layers.map((l) => l.id)).toEqual([
        "store",
        "trade_area",
      ]);
    });

    it("rejects an empty page (no datasets AND no valid overlay)", () => {
      const input = overlayOnlySpec();
      delete input["layers"];
      expect(agentPageFromUnknown(input)).toBeUndefined();
    });

    it("rejects an overlay-only page whose layers block is malformed", () => {
      const input = overlayOnlySpec();
      input["layers"] = { layers: "not-an-array" };
      expect(agentPageFromUnknown(input)).toBeUndefined();
    });

    it("UNCHANGED: a page WITH datasets still requires a resolvable map", () => {
      const input = baseSpec();
      delete input["map"];
      // datasets present but no map -> still rejected, exactly as before.
      expect(agentPageFromUnknown(input)).toBeUndefined();
    });

    it("UNCHANGED: a page WITH datasets still requires >=1 surviving facet", () => {
      const input = baseSpec();
      input["facets"] = [];
      expect(agentPageFromUnknown(input)).toBeUndefined();
    });

    it("a page with BOTH datasets and an overlay keeps the choropleth map + the overlay", () => {
      const input = baseSpec();
      input["layers"] = {
        layers: [
          { id: "store", label: "Store", kind: "point", geojson: samplePoint },
        ],
      };
      const page = agentPageFromUnknown(input);
      expect(page?.map?.datasetId).toBe("map");
      expect(page?.facets?.length).toBe(1);
      expect(page?.layers?.layers[0]?.id).toBe("store");
    });
  });

  describe("multiLayerMapSpecFromUnknown (standalone)", () => {
    it("returns undefined for non-objects, missing layers, and empty arrays", () => {
      expect(multiLayerMapSpecFromUnknown(null)).toBeUndefined();
      expect(multiLayerMapSpecFromUnknown("x")).toBeUndefined();
      expect(multiLayerMapSpecFromUnknown({})).toBeUndefined();
      expect(multiLayerMapSpecFromUnknown({ layers: [] })).toBeUndefined();
    });

    it("validates each LayerStyle field independently, keeping good fields and dropping a bad one", () => {
      const spec = multiLayerMapSpecFromUnknown({
        layers: [
          {
            id: "s",
            label: "S",
            kind: "polygon",
            geojson: samplePolygon,
            style: {
              fill: "#fff",
              strokeWidth: "thick", // bad type -> dropped
              dashed: true,
              pointRadius: Number.NaN, // non-finite -> dropped
            },
          },
        ],
      });
      expect(spec?.layers[0]?.style).toEqual({ fill: "#fff", dashed: true });
    });

    it("omits a style object entirely when no style field is valid", () => {
      const spec = multiLayerMapSpecFromUnknown({
        layers: [
          {
            id: "s",
            label: "S",
            kind: "line",
            geojson: samplePolygon,
            style: { strokeWidth: "nope" },
          },
        ],
      });
      expect(spec?.layers[0]).not.toHaveProperty("style");
    });

    it("accepts a same-origin first-party basemap via the shared validator", () => {
      const spec = multiLayerMapSpecFromUnknown({
        basemap: { kind: "raster-xyz", url: "/basemap/{z}/{x}/{y}.png" },
        layers: [{ id: "s", label: "S", kind: "point", geojson: samplePoint }],
      });
      expect(spec?.basemap).toEqual({
        kind: "raster-xyz",
        url: "/basemap/{z}/{x}/{y}.png",
      });
    });
  });
});

describe("agentPageFromUnknown mapSelector (#81)", () => {
  function selectorSpec(mapSelector: unknown): Record<string, unknown> {
    const input = baseSpec();
    input["mapSelector"] = mapSelector;
    return input;
  }

  const validSelector = {
    label: "Measure",
    defaultOptionId: "total",
    options: [
      {
        id: "total",
        label: "Total contributions",
        map: {
          datasetId: "map",
          basemap: "osm",
          measureKey: "contributions_amount",
        },
      },
      { id: "byGeo", label: "By geography", map: { datasetId: "geographies" } },
    ],
  };

  it("validates a well-formed mapSelector, carrying EVERY field (drift guard)", () => {
    const spec = agentPageFromUnknown(
      selectorSpec(validSelector),
    ) as AgentPageSpec;
    expect(spec.mapSelector).toBeDefined();
    // #41 round-trip: every AgentMapSelectorSpec / AgentMapViewOptionSpec field
    // must survive the untrusted-JSON path (regression guard against a new
    // field being silently dropped by mapSelectorFromUnknown).
    for (const key of Object.keys(MAP_SELECTOR_KEYS)) {
      expect(spec.mapSelector).toHaveProperty(key);
    }
    for (const key of Object.keys(MAP_VIEW_OPTION_KEYS)) {
      expect(spec.mapSelector?.options[0]).toHaveProperty(key);
    }
    expect(spec.mapSelector?.label).toBe("Measure");
    expect(spec.mapSelector?.defaultOptionId).toBe("total");
    expect(spec.mapSelector?.options.map((option) => option.id)).toEqual([
      "total",
      "byGeo",
    ]);
    expect(spec.mapSelector?.options[0]?.map).toEqual({
      datasetId: "map",
      basemap: "osm",
      measureKey: "contributions_amount",
    });
  });

  it("drops an option whose map references a missing dataset", () => {
    const spec = agentPageFromUnknown(
      selectorSpec({
        options: [
          { id: "ok", label: "OK", map: { datasetId: "map" } },
          { id: "ghost", label: "Ghost", map: { datasetId: "nope" } },
        ],
      }),
    ) as AgentPageSpec;
    expect(spec.mapSelector?.options.map((option) => option.id)).toEqual([
      "ok",
    ]);
  });

  it("drops the whole selector when no option survives, keeping the static map", () => {
    const spec = agentPageFromUnknown(
      selectorSpec({
        options: [{ id: "ghost", label: "Ghost", map: { datasetId: "nope" } }],
      }),
    ) as AgentPageSpec;
    expect(spec.mapSelector).toBeUndefined();
    // The page itself still validates off its static map + surviving facet.
    expect(spec.map).toEqual({ datasetId: "map", basemap: "osm" });
  });

  it("drops a defaultOptionId that names no surviving option", () => {
    const spec = agentPageFromUnknown(
      selectorSpec({
        defaultOptionId: "gone",
        options: [{ id: "ok", label: "OK", map: { datasetId: "map" } }],
      }),
    ) as AgentPageSpec;
    expect(spec.mapSelector?.defaultOptionId).toBeUndefined();
    expect(spec.mapSelector?.options.map((option) => option.id)).toEqual([
      "ok",
    ]);
  });

  it("ignores a mapSelector that is not an object or carries no options array", () => {
    expect(
      (agentPageFromUnknown(selectorSpec("nope")) as AgentPageSpec).mapSelector,
    ).toBeUndefined();
    expect(
      (agentPageFromUnknown(selectorSpec({ label: "x" })) as AgentPageSpec)
        .mapSelector,
    ).toBeUndefined();
  });

  it("drops an option missing id or label (fail-individually)", () => {
    const spec = agentPageFromUnknown(
      selectorSpec({
        options: [
          { label: "No id", map: { datasetId: "map" } },
          { id: "ok", label: "OK", map: { datasetId: "map" } },
        ],
      }),
    ) as AgentPageSpec;
    expect(spec.mapSelector?.options.map((option) => option.id)).toEqual([
      "ok",
    ]);
  });

  it("resolves to undefined on an overlay-only page (no datasets to reference)", () => {
    const input: Record<string, unknown> = {
      id: "ov",
      title: "Overlay",
      entity: { geoid: "G" },
      geography: { level: "county", vintage: "2024" },
      datasets: [],
      layers: {
        layers: [{ id: "s", label: "S", kind: "point", geojson: samplePoint }],
      },
      mapSelector: {
        options: [{ id: "ok", label: "OK", map: { datasetId: "map" } }],
      },
    };
    const spec = agentPageFromUnknown(input) as AgentPageSpec;
    expect(spec).toBeDefined();
    expect(spec.mapSelector).toBeUndefined();
  });
});
