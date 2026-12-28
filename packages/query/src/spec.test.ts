/* SPDX-License-Identifier: Apache-2.0 */
import { describe, expect, it } from "vitest";
import type {
  Capabilities,
  MapViewSpec,
  PanelSpec,
  QueryGroup,
  QueryResponse,
  QuerySelect,
  QuerySpec,
  Registry,
} from "@theodolite/core";
import {
  aliasForField,
  builderFieldsFromRegistry,
  columnLabelsFromRegistry,
  dashboardFromDatasets,
  dashboardFromQuery,
  dashboardSnapshot,
  dashboardFromUnknown,
  hideRestrictedFor,
  omitResponseColumns,
  omitRestrictedSelect,
  omitRestrictedWhere,
  queryForDataset,
  queryGroupFromUnknown,
  restrictedExportKeys,
  restrictedResponseKeys,
  softRenderResponseKeys,
  selectsFromRegistry,
  specFromParts,
  withRestrictedFieldsOmitted,
  withRestrictedSelectOmitted,
  withRestrictedWhereOmitted,
} from "./spec";

const registry: Registry = {
  vocabularyVersion: "civic-ontology/1.x",
  fields: [
    {
      id: "contributions.amount",
      label: "Contribution amount",
      type: "money",
      aggregations: ["sum", "mean"],
      levels: ["county"],
      vintages: ["2024"],
      temporal: "cycle",
      suppressionClass: "public",
      provenance: "mock",
    },
    {
      id: "acs.median_household_income",
      label: "Median household income",
      type: "money",
      aggregations: ["value"],
      levels: ["county"],
      vintages: ["2024"],
      temporal: "vintage",
      suppressionClass: "public",
      provenance: "mock",
    },
  ],
  dimensions: [{ id: "party", label: "Party", values: ["DEM"] }],
};

describe("specFromParts", () => {
  it("selects every registry field with a stable alias", () => {
    const spec = specFromParts({
      registry,
      geography: { level: "county", vintage: "2024" },
      limit: 10,
    });
    expect(spec.select).toHaveLength(2);
    expect(spec.select[0]?.as).toBe(aliasForField("contributions.amount"));
    expect(spec.select[0]?.agg).toBe("sum");
    expect(spec.grain).toEqual([]);
    expect(spec.order?.[0]?.direction).toBe("desc");
    expect(spec.limit).toBe(10);
    expect(spec.where).toBeUndefined();
  });

  it("defaults to aggregate grain, not list grain (regression: a public/anonymous entitlement tier may reject grain=list with 403 grain_forbidden; aggregate grain already returns one row per geography, which every default panel needs)", () => {
    const spec = specFromParts({
      registry,
      geography: { level: "county", vintage: "2024" },
    });
    // Empty grain array is Theodolite's own encoding of "aggregate" --
    // A host adapter maps a non-empty
    // grain array to the server's grain="list" and an empty array to
    // grain="aggregate". A non-empty default here silently 403s for every
    // anonymous dashboard visitor.
    expect(spec.grain).toEqual([]);
    expect(spec.grain).not.toContain("geoid");
  });

  it("keeps a where group when it has rules", () => {
    const spec = specFromParts({
      registry,
      geography: { level: "county", vintage: "2024" },
      where: {
        combinator: "and",
        rules: [{ field: "name", operator: "=", value: "Travis" }],
      },
    });
    expect(spec.where?.rules).toHaveLength(1);
  });
});

describe("builderFieldsFromRegistry", () => {
  it("includes identity columns, fields, and dimensions", () => {
    const fields = builderFieldsFromRegistry(registry);
    expect(fields.map((field) => field.name)).toEqual([
      "geoid",
      "name",
      "contributions.amount",
      "acs.median_household_income",
      "party",
    ]);
  });

  it("hides restricted fields when asked", () => {
    const fields = builderFieldsFromRegistry(
      {
        ...registry,
        fields: [
          ...registry.fields,
          {
            id: "donor.ssn",
            label: "SSN",
            type: "category",
            aggregations: ["value"],
            levels: ["county"],
            vintages: ["2024"],
            temporal: "none",
            suppressionClass: "restricted",
            provenance: "mock",
          },
        ],
      },
      { hideRestricted: true },
    );
    expect(fields.map((field) => field.name)).not.toContain("donor.ssn");
  });
});

describe("dashboardFromQuery", () => {
  it("wraps one query in map, chart, and table panels", () => {
    const spec = specFromParts({
      registry,
      geography: { level: "county", vintage: "2024" },
      limit: 5,
    });
    const dashboard = dashboardFromQuery(spec);
    expect(dashboard.datasets).toHaveLength(1);
    expect(dashboard.datasets[0]?.id).toBe("primary");
    expect(dashboard.panels.map((panel) => panel.kind)).toEqual([
      "map",
      "chart",
      "table",
    ]);
    expect(dashboard.panels.map((panel) => panel.datasetId)).toEqual([
      "primary",
      "primary",
      "primary",
    ]);
    expect(dashboard.datasets[0]?.query.limit).toBe(5);
    expect(dashboard.panels[0]?.mapView?.basemap).toBe("osm");
    expect(queryForDataset(dashboard, "primary")?.limit).toBe(5);
  });

  it("binds map and table to different datasets", () => {
    const primary = specFromParts({
      registry,
      geography: { level: "county", vintage: "2024" },
      limit: 5,
    });
    const acs = specFromParts({
      registry: {
        ...registry,
        fields: registry.fields.filter((field) => field.id.startsWith("acs.")),
      },
      geography: { level: "county", vintage: "2024" },
      limit: 5,
    });
    const dashboard = dashboardFromDatasets({
      datasets: [
        { id: "primary", title: "Contributions", query: primary },
        { id: "acs", title: "ACS", query: acs },
      ],
      mapDatasetId: "primary",
      chartDatasetId: "primary",
      tableDatasetId: "acs",
    });
    expect(dashboard.panels[0]?.datasetId).toBe("primary");
    expect(dashboard.panels[2]?.datasetId).toBe("acs");
    expect(queryForDataset(dashboard, "acs")?.select[0]?.field).toBe(
      "acs.median_household_income",
    );
  });

  it("records a geoid relation when the map has an overlay dataset", () => {
    const spec = specFromParts({
      registry,
      geography: { level: "county", vintage: "2024" },
      limit: 5,
    });
    const dashboard = dashboardFromDatasets({
      datasets: [
        { id: "primary", title: "Contributions", query: spec },
        { id: "acs", title: "ACS", query: spec },
      ],
      mapDatasetId: "primary",
      chartDatasetId: "primary",
      tableDatasetId: "acs",
      overlayDatasetId: "acs",
    });
    expect(dashboard.panels[0]?.overlayDatasetId).toBe("acs");
    expect(dashboard.relations).toEqual([
      { leftDatasetId: "primary", rightDatasetId: "acs", on: "geoid" },
    ]);
  });
});

describe("dashboardSnapshot", () => {
  it("stores filters beside datasets, not inside dataset queries", () => {
    const query = specFromParts({
      registry,
      geography: { level: "county", vintage: "2024" },
      limit: 5,
    });
    const dashboard = dashboardSnapshot({
      datasets: [{ id: "primary", title: "Contributions", query }],
      panels: [
        {
          id: "table",
          title: "Table",
          kind: "table",
          datasetId: "primary",
        },
      ],
      filters: [{ id: "place", field: "geoid", operator: "=", value: "48453" }],
    });
    expect(dashboard.datasets[0]?.query.where).toBeUndefined();
    expect(dashboard.filters?.[0]?.value).toBe("48453");
  });

  it("round-trips a snapshot through dashboardFromUnknown", () => {
    const query = specFromParts({
      registry,
      geography: { level: "county", vintage: "2024" },
      limit: 5,
    });
    const snapshot = dashboardSnapshot({
      datasets: [{ id: "primary", title: "Contributions", query }],
      panels: [
        {
          id: "table",
          title: "Table",
          kind: "table",
          datasetId: "primary",
        },
      ],
      filters: [{ id: "place", field: "geoid", operator: "=", value: "48453" }],
    });
    const parsed = dashboardFromUnknown(snapshot);
    expect(parsed?.panels[0]?.kind).toBe("table");
    expect(parsed?.filters?.[0]?.value).toBe("48453");
  });

  it("keeps scatter axis keys on a panel", () => {
    const parsed = dashboardFromUnknown({
      id: "playground",
      title: "Scatter",
      datasets: [
        {
          id: "primary",
          title: "Contributions",
          query: specFromParts({
            registry,
            geography: { level: "county", vintage: "2024" },
            limit: 5,
          }),
        },
      ],
      panels: [
        {
          id: "xy",
          title: "XY",
          kind: "scatter",
          datasetId: "primary",
          scatter: { xKey: "income", yKey: "total" },
        },
      ],
    });
    expect(parsed?.panels[0]?.scatter).toEqual({
      xKey: "income",
      yKey: "total",
    });
  });

  it("keeps a first-party same-origin basemap on a map panel, drops an external one", () => {
    const dataset = {
      id: "primary",
      title: "Contributions",
      query: specFromParts({
        registry,
        geography: { level: "county", vintage: "2024" },
        limit: 5,
      }),
    };
    const firstParty = dashboardFromUnknown({
      id: "playground",
      title: "Map",
      datasets: [dataset],
      panels: [
        {
          id: "map",
          title: "Map",
          kind: "map",
          datasetId: "primary",
          mapView: {
            basemap: { kind: "raster-xyz", url: "/basemap/{z}/{x}/{y}.png" },
          },
        },
      ],
    });
    expect(firstParty?.panels[0]?.mapView?.basemap).toEqual({
      kind: "raster-xyz",
      url: "/basemap/{z}/{x}/{y}.png",
    });

    const external = dashboardFromUnknown({
      id: "playground",
      title: "Map",
      datasets: [dataset],
      panels: [
        {
          id: "map",
          title: "Map",
          kind: "map",
          datasetId: "primary",
          mapView: {
            basemap: {
              kind: "raster-xyz",
              url: "https://tile.external/{z}/{x}/{y}.png",
            },
          },
        },
      ],
    });
    // The external basemap is rejected => the whole mapView is dropped.
    expect(external?.panels[0]?.mapView).toBeUndefined();
  });

  it("keeps a line panel kind", () => {
    const parsed = dashboardFromUnknown({
      id: "playground",
      title: "Line",
      datasets: [
        {
          id: "primary",
          title: "Contributions",
          query: specFromParts({
            registry,
            geography: { level: "county", vintage: "2024" },
            limit: 5,
          }),
        },
      ],
      panels: [
        {
          id: "trend",
          title: "Line",
          kind: "line",
          datasetId: "primary",
        },
      ],
    });
    expect(parsed?.panels[0]?.kind).toBe("line");
  });

  it("keeps a sparkline panel kind (reachable through the untrusted dashboard path)", () => {
    const parsed = dashboardFromUnknown({
      id: "playground",
      title: "Sparkline",
      datasets: [
        {
          id: "primary",
          title: "Contributions",
          query: specFromParts({
            registry,
            geography: { level: "county", vintage: "2024" },
            limit: 5,
          }),
        },
      ],
      panels: [
        {
          id: "trend",
          title: "Revenue trend",
          kind: "sparkline",
          datasetId: "primary",
        },
      ],
    });
    expect(parsed?.panels[0]?.kind).toBe("sparkline");
  });

  it("keeps a pie panel kind (reachable through the untrusted dashboard path)", () => {
    const parsed = dashboardFromUnknown({
      id: "playground",
      title: "Pie",
      datasets: [
        {
          id: "primary",
          title: "Contributions",
          query: specFromParts({
            registry,
            geography: { level: "county", vintage: "2024" },
            limit: 5,
          }),
        },
      ],
      panels: [
        {
          id: "share",
          title: "Share by county",
          kind: "pie",
          datasetId: "primary",
        },
      ],
    });
    expect(parsed?.panels[0]?.kind).toBe("pie");
  });

  it("keeps a histogram panel kind (reachable through the untrusted dashboard path)", () => {
    const parsed = dashboardFromUnknown({
      id: "playground",
      title: "Histogram",
      datasets: [
        {
          id: "primary",
          title: "Contributions",
          query: specFromParts({
            registry,
            geography: { level: "county", vintage: "2024" },
            limit: 5,
          }),
        },
      ],
      panels: [
        {
          id: "dist",
          title: "Distribution",
          kind: "histogram",
          datasetId: "primary",
        },
      ],
    });
    expect(parsed?.panels[0]?.kind).toBe("histogram");
  });

  it("keeps a dotPlot panel kind (reachable through the untrusted dashboard path)", () => {
    const parsed = dashboardFromUnknown({
      id: "playground",
      title: "Dot plot",
      datasets: [
        {
          id: "primary",
          title: "Contributions",
          query: specFromParts({
            registry,
            geography: { level: "county", vintage: "2024" },
            limit: 5,
          }),
        },
      ],
      panels: [
        {
          id: "ranked",
          title: "Ranked counties",
          kind: "dotPlot",
          datasetId: "primary",
        },
      ],
    });
    expect(parsed?.panels[0]?.kind).toBe("dotPlot");
  });

  it("keeps a facetGrid panel kind (reachable through the untrusted dashboard path)", () => {
    const parsed = dashboardFromUnknown({
      id: "playground",
      title: "Facet grid",
      datasets: [
        {
          id: "primary",
          title: "Contributions",
          query: specFromParts({
            registry,
            geography: { level: "county", vintage: "2024" },
            limit: 5,
          }),
        },
      ],
      panels: [
        {
          id: "facets",
          title: "By measure",
          kind: "facetGrid",
          datasetId: "primary",
        },
      ],
    });
    expect(parsed?.panels[0]?.kind).toBe("facetGrid");
  });

  it("keeps a statusPanel panel kind (reachable through the untrusted dashboard path)", () => {
    const parsed = dashboardFromUnknown({
      id: "playground",
      title: "Status panel",
      datasets: [
        {
          id: "primary",
          title: "Contributions",
          query: specFromParts({
            registry,
            geography: { level: "county", vintage: "2024" },
            limit: 5,
          }),
        },
      ],
      panels: [
        {
          id: "kpis",
          title: "Headline",
          kind: "statusPanel",
          datasetId: "primary",
        },
      ],
    });
    expect(parsed?.panels[0]?.kind).toBe("statusPanel");
  });

  it("keeps a waveTrend panel kind (reachable through the untrusted dashboard path)", () => {
    const parsed = dashboardFromUnknown({
      id: "playground",
      title: "Wave trend",
      datasets: [
        {
          id: "primary",
          title: "Contributions",
          query: specFromParts({
            registry,
            geography: { level: "county", vintage: "2024" },
            limit: 5,
          }),
        },
      ],
      panels: [
        {
          id: "wave",
          title: "Ranked wave",
          kind: "waveTrend",
          datasetId: "primary",
        },
      ],
    });
    expect(parsed?.panels[0]?.kind).toBe("waveTrend");
  });

  it("keeps a heatmap panel kind (reachable through the untrusted dashboard path)", () => {
    const parsed = dashboardFromUnknown({
      id: "playground",
      title: "Heatmap",
      datasets: [
        {
          id: "primary",
          title: "Contributions",
          query: specFromParts({
            registry,
            geography: { level: "county", vintage: "2024" },
            limit: 5,
          }),
        },
      ],
      panels: [
        {
          id: "heat",
          title: "Category × measure",
          kind: "heatmap",
          datasetId: "primary",
        },
      ],
    });
    expect(parsed?.panels[0]?.kind).toBe("heatmap");
  });

  it("keeps a sankey panel kind", () => {
    const parsed = dashboardFromUnknown({
      id: "playground",
      title: "Sankey",
      datasets: [
        {
          id: "primary",
          title: "Contributions",
          query: specFromParts({
            registry,
            geography: { level: "county", vintage: "2024" },
            limit: 5,
          }),
        },
      ],
      panels: [
        {
          id: "flow",
          title: "Sankey",
          kind: "sankey",
          datasetId: "primary",
        },
      ],
    });
    expect(parsed?.panels[0]?.kind).toBe("sankey");
  });

  it("keeps a topN panel kind", () => {
    const parsed = dashboardFromUnknown({
      id: "playground",
      title: "Top N",
      datasets: [
        {
          id: "primary",
          title: "Contributions",
          query: specFromParts({
            registry,
            geography: { level: "county", vintage: "2024" },
            limit: 5,
          }),
        },
      ],
      panels: [
        {
          id: "top-donors",
          title: "Top donors",
          kind: "topN",
          datasetId: "primary",
        },
      ],
    });
    expect(parsed?.panels[0]?.kind).toBe("topN");
  });

  it("keeps a timeline panel kind", () => {
    const parsed = dashboardFromUnknown({
      id: "playground",
      title: "Timeline",
      datasets: [
        {
          id: "primary",
          title: "Contributions",
          query: specFromParts({
            registry,
            geography: { level: "county", vintage: "2024" },
            limit: 5,
          }),
        },
      ],
      panels: [
        {
          id: "events",
          title: "Event timeline",
          kind: "timeline",
          datasetId: "primary",
        },
      ],
    });
    expect(parsed?.panels[0]?.kind).toBe("timeline");
  });

  it("keeps a map measure key", () => {
    const parsed = dashboardFromUnknown({
      id: "playground",
      title: "Map",
      datasets: [
        {
          id: "primary",
          title: "Contributions",
          query: specFromParts({
            registry,
            geography: { level: "county", vintage: "2024" },
            limit: 5,
          }),
        },
      ],
      panels: [
        {
          id: "map",
          title: "Map",
          kind: "map",
          datasetId: "primary",
          mapView: { basemap: "osm", measureKey: "income" },
        },
      ],
    });
    expect(parsed?.panels[0]?.mapView?.measureKey).toBe("income");
  });

  // Regression for #31: the `"layers"` vector-overlay panel kind must be
  // reachable through the untrusted dashboard-spec JSON path (the embed's
  // `dashboard-spec` attribute -> dashboardFromUnknown -> panelSpecFromUnknown),
  // not only through the AgentPage overlay path. Before the fix `isPanelKind`
  // omitted "layers" (so the panel was SILENTLY DROPPED) and
  // panelSpecFromUnknown never carried the validated MultiLayerMapSpec.
  describe('"layers" panel through the untrusted dashboard-spec path (#31)', () => {
    const layersDataset = {
      id: "primary",
      title: "Contributions",
      query: specFromParts({
        registry,
        geography: { level: "county", vintage: "2024" },
        limit: 5,
      }),
    };
    const wellFormedLayers = {
      basemap: "none",
      projectionCode: "EPSG:5070",
      layers: [
        {
          id: "store",
          label: "Store",
          kind: "point",
          geojson: { type: "Point", coordinates: [0, 0] },
          style: { fill: "#1A2D7A", pointRadius: 7 },
        },
        {
          id: "catchment",
          label: "Trade area (Huff)",
          kind: "polygon",
          geojson: { type: "Polygon", coordinates: [] },
          style: { stroke: "#1A2D7A", dashed: true },
          attribution: "StoreMinder Huff model",
        },
      ],
    };

    it("round-trips a layers panel (reachable through the JSON path) with its layers intact, alongside a sibling map panel", () => {
      const parsed = dashboardFromUnknown({
        id: "playground",
        title: "Overlay dashboard",
        datasets: [layersDataset],
        panels: [
          {
            id: "map",
            title: "Choropleth",
            kind: "map",
            datasetId: "primary",
          },
          {
            id: "overlay",
            title: "Store + trade area",
            kind: "layers",
            datasetId: "primary",
            layers: wellFormedLayers,
          },
        ],
      });
      // Pre-fix the layers panel was silently dropped -> only the map panel
      // survived (length 1). The fix makes it reachable (length 2).
      expect(parsed?.panels.length).toBe(2);
      expect(parsed?.panels[1]?.kind).toBe("layers");
      expect(parsed?.panels[1]?.layers?.basemap).toBe("none");
      expect(parsed?.panels[1]?.layers?.projectionCode).toBe("EPSG:5070");
      expect(parsed?.panels[1]?.layers?.layers.map((l) => l.id)).toEqual([
        "store",
        "catchment",
      ]);
      expect(parsed?.panels[1]?.layers?.layers[0]?.style).toEqual({
        fill: "#1A2D7A",
        pointRadius: 7,
      });
    });

    it("sanitizes the untrusted overlay: an invalid individual layer is dropped, valid ones survive (trust boundary, not whole-panel rejection)", () => {
      const parsed = dashboardFromUnknown({
        id: "playground",
        title: "Overlay dashboard",
        datasets: [layersDataset],
        panels: [
          {
            id: "overlay",
            title: "Store + trade area",
            kind: "layers",
            datasetId: "primary",
            layers: {
              layers: [
                {
                  id: "store",
                  label: "Store",
                  kind: "point",
                  geojson: { type: "Point", coordinates: [0, 0] },
                },
                // Untrusted junk: geojson is a primitive (never a valid
                // GeoJSON object) -> this layer must be dropped by the shared
                // validator before it ever reaches the OpenLayers reader.
                {
                  id: "evil",
                  label: "evil",
                  kind: "point",
                  geojson: "<script>alert(1)</script>",
                },
              ],
            },
          },
        ],
      });
      expect(parsed?.panels[0]?.kind).toBe("layers");
      expect(parsed?.panels[0]?.layers?.layers.map((l) => l.id)).toEqual([
        "store",
      ]);
    });

    it("drops a malformed layers block but STILL keeps the panel (non-fatal contract)", () => {
      const parsed = dashboardFromUnknown({
        id: "playground",
        title: "Overlay dashboard",
        datasets: [layersDataset],
        panels: [
          {
            id: "overlay",
            title: "Overlay",
            kind: "layers",
            datasetId: "primary",
            layers: { layers: "not-an-array" },
          },
        ],
      });
      expect(parsed?.panels[0]?.kind).toBe("layers");
      expect(parsed?.panels[0]?.layers).toBeUndefined();
    });
  });

  it("rejects a spec with no panels", () => {
    expect(
      dashboardFromUnknown({
        id: "playground",
        title: "Empty",
        datasets: [],
        panels: [],
      }),
    ).toBeUndefined();
  });
});

describe("untrusted-JSON validator drift guard (arch-review #41)", () => {
  // Compile-time half: adding or removing a field on PanelSpec / MapViewSpec
  // breaks these `satisfies` checks until the key list is updated, which forces
  // the author to the round-trip assertions below -- so a new spec field cannot
  // be silently dropped by panelSpecFromUnknown / dashboardFromUnknown the way
  // the `"layers"` field was in #31.
  const PANEL_SPEC_KEYS = {
    id: true,
    title: true,
    kind: true,
    datasetId: true,
    overlayDatasetId: true,
    mapView: true,
    layout: true,
    scatter: true,
    layers: true,
  } satisfies Record<keyof PanelSpec, true>;

  const MAP_VIEW_KEYS = {
    basemap: true,
    zoom: true,
    minZoom: true,
    maxZoom: true,
    measureKey: true,
    measure2: true,
    center: true,
  } satisfies Record<keyof MapViewSpec, true>;

  // A panel with EVERY optional PanelSpec field populated with a valid value.
  // panelSpecFromUnknown carries each field by presence, not by kind, so one
  // panel exercises them all.
  const fullPanel = {
    id: "p",
    title: "Everything",
    kind: "map",
    datasetId: "primary",
    overlayDatasetId: "acs",
    mapView: {
      basemap: "osm",
      zoom: 6,
      minZoom: 3,
      maxZoom: 12,
      measureKey: "total",
      measure2: "income",
      center: [-97.7, 30.3],
    },
    layout: { x: 0, y: 0, w: 4, h: 3 },
    scatter: { xKey: "income", yKey: "total" },
    layers: {
      basemap: "none",
      projectionCode: "EPSG:5070",
      layers: [
        {
          id: "store",
          label: "Store",
          kind: "point",
          geojson: { type: "Point", coordinates: [0, 0] },
        },
      ],
    },
  };

  function parseFullPanel(): PanelSpec | undefined {
    return dashboardFromUnknown({
      id: "playground",
      title: "Full",
      datasets: [
        {
          id: "primary",
          title: "Contributions",
          query: specFromParts({
            registry,
            geography: { level: "county", vintage: "2024" },
            limit: 5,
          }),
        },
        {
          id: "acs",
          title: "ACS",
          query: specFromParts({
            registry,
            geography: { level: "county", vintage: "2024" },
            limit: 5,
          }),
        },
      ],
      panels: [fullPanel],
    })?.panels[0];
  }

  it("carries EVERY PanelSpec field through the untrusted dashboard-spec path", () => {
    const panel = parseFullPanel();
    expect(panel).toBeDefined();
    for (const key of Object.keys(PANEL_SPEC_KEYS)) {
      expect(panel).toHaveProperty(key);
    }
  });

  it("carries EVERY MapViewSpec field (regression: zoom/minZoom/maxZoom were dropped)", () => {
    const mapView = parseFullPanel()?.mapView;
    expect(mapView).toBeDefined();
    for (const key of Object.keys(MAP_VIEW_KEYS)) {
      expect(mapView).toHaveProperty(key);
    }
    expect(mapView?.zoom).toBe(6);
    expect(mapView?.minZoom).toBe(3);
    expect(mapView?.maxZoom).toBe(12);
    expect(mapView?.center).toEqual([-97.7, 30.3]);
  });

  it("drops a center that is not a finite [lon, lat] pair", () => {
    // Partial/NaN/wrong-arity centers are dropped wholesale (a half-center is
    // meaningless to the OL view) while the rest of the mapView survives.
    for (const bad of [
      [-97.7],
      [-97.7, 30.3, 1],
      [-97.7, Number.NaN],
      ["-97.7", 30.3],
      "nope",
    ]) {
      const panel = dashboardFromUnknown({
        id: "p",
        title: "T",
        datasets: [
          {
            id: "primary",
            title: "C",
            query: specFromParts({
              registry,
              geography: { level: "county", vintage: "2024" },
              limit: 5,
            }),
          },
        ],
        panels: [
          {
            id: "p",
            title: "T",
            kind: "map",
            datasetId: "primary",
            mapView: { basemap: "osm", center: bad },
          },
        ],
      })?.panels[0];
      expect(panel?.mapView).toBeDefined();
      expect(panel?.mapView?.center).toBeUndefined();
    }
  });
});

describe("queryGroupFromUnknown", () => {
  it("accepts a react-querybuilder shaped group", () => {
    const group = queryGroupFromUnknown({
      combinator: "and",
      rules: [{ field: "geoid", operator: "=", value: "48453" }],
    });
    expect(group?.rules[0]).toEqual({
      field: "geoid",
      operator: "=",
      value: "48453",
    });
  });
});

const restrictedRegistry: Registry = {
  vocabularyVersion: "civic-ontology/1.x",
  fields: [
    {
      id: "contributions.amount",
      label: "Contribution amount",
      type: "money",
      aggregations: ["sum"],
      levels: ["county"],
      vintages: ["2024"],
      temporal: "cycle",
      suppressionClass: "public",
      provenance: "mock",
    },
    {
      id: "donors.name",
      label: "Donor name",
      type: "category",
      aggregations: ["value"],
      levels: ["county"],
      vintages: ["2024"],
      temporal: "none",
      suppressionClass: "restricted",
      provenance: "mock",
    },
  ],
  dimensions: [],
};

const exportableCaps: Capabilities = {
  entitlement: "staff",
  suppression: { kThreshold: 10, buckets: "k>=10" },
  restrictedSurfacesExist: true,
  projections: {
    equalArea: "EPSG:5070",
    webMercator: "EPSG:3857",
    default: "EPSG:5070",
  },
  levels: ["county"],
  vintages: ["2024"],
  export: { formats: ["csv"], restrictedFieldsExportable: true },
};

describe("columnLabelsFromRegistry", () => {
  it("maps identity columns plus each field's aliased key to its label", () => {
    const labels = columnLabelsFromRegistry(restrictedRegistry);
    expect(labels["geoid"]).toBe("GEOID");
    expect(labels["name"]).toBe("Name");
    expect(labels["contributions_amount"]).toBe("Contribution amount");
    expect(labels["donors_name"]).toBe("Donor name");
  });

  it("returns just the identity labels when the registry is undefined", () => {
    expect(columnLabelsFromRegistry(undefined)).toEqual({
      geoid: "GEOID",
      name: "Name",
    });
  });
});

describe("restrictedExportKeys", () => {
  it("returns restricted field aliases only when export is gated", () => {
    const caps: Capabilities = {
      ...exportableCaps,
      export: { formats: ["csv"], restrictedFieldsExportable: false },
    };
    expect(restrictedExportKeys(restrictedRegistry, caps)).toEqual([
      "donors_name",
    ]);
  });

  it("returns nothing when restricted fields are exportable", () => {
    expect(restrictedExportKeys(restrictedRegistry, exportableCaps)).toEqual(
      [],
    );
  });

  it("returns nothing when the registry is unknown (cannot enumerate)", () => {
    expect(restrictedExportKeys(undefined, exportableCaps)).toEqual([]);
    expect(restrictedExportKeys(undefined, undefined)).toEqual([]);
  });

  // Capabilities not (yet) loaded must fail CLOSED --
  // omit restricted fields rather than returning [] ("export everything").
  it("fails closed when capabilities are unknown but the registry is known", () => {
    expect(restrictedExportKeys(restrictedRegistry, undefined)).toEqual([
      "donors_name",
    ]);
  });

  it("fails closed when the export block is missing on a present capabilities object", () => {
    const noExport = {
      ...exportableCaps,
      export: undefined,
    } as unknown as Capabilities;
    expect(restrictedExportKeys(restrictedRegistry, noExport)).toEqual([
      "donors_name",
    ]);
  });
});

describe("hideRestrictedFor", () => {
  it("hides restricted for the public tier and when capabilities are unknown", () => {
    expect(hideRestrictedFor(undefined)).toBe(true);
    expect(
      hideRestrictedFor({ ...exportableCaps, entitlement: "public" }),
    ).toBe(true);
  });

  it("shows restricted for explicitly entitled tiers", () => {
    expect(
      hideRestrictedFor({ ...exportableCaps, entitlement: "authenticated" }),
    ).toBe(false);
    expect(hideRestrictedFor({ ...exportableCaps, entitlement: "staff" })).toBe(
      false,
    );
  });
});

describe("selectsFromRegistry", () => {
  it("selects every field by default", () => {
    expect(selectsFromRegistry(restrictedRegistry).map((s) => s.field)).toEqual(
      ["contributions.amount", "donors.name"],
    );
  });

  it("omits restricted fields from the fetched select set when asked", () => {
    const select = selectsFromRegistry(restrictedRegistry, {
      hideRestricted: true,
    });
    expect(select.map((s) => s.field)).toEqual(["contributions.amount"]);
    expect(select.some((s) => s.field === "donors.name")).toBe(false);
  });
});

describe("specFromParts hideRestricted", () => {
  it("does not select restricted fields when hideRestricted is set", () => {
    const spec = specFromParts({
      registry: restrictedRegistry,
      geography: { level: "county", vintage: "2024" },
      hideRestricted: true,
    });
    expect(spec.select.map((s) => s.field)).toEqual(["contributions.amount"]);
  });
});

describe("restrictedResponseKeys", () => {
  it("returns the response key of a restricted field under its CANONICAL alias", () => {
    const select = selectsFromRegistry(restrictedRegistry);
    expect(restrictedResponseKeys(restrictedRegistry, select)).toEqual([
      "donors_name",
    ]);
  });

  // A non-canonical `as` (crafted AgentPage spec) must still be
  // caught -- keying on aliasForField(field.id) alone would miss "dn".
  it("catches a restricted field aliased to a non-canonical key", () => {
    const select: QuerySelect[] = [
      { field: "contributions.amount", agg: "sum", as: "amt" },
      { field: "donors.name", agg: "value", as: "dn" },
    ];
    expect(restrictedResponseKeys(restrictedRegistry, select)).toEqual(["dn"]);
  });

  it("returns nothing when the registry is unknown or no restricted field is selected", () => {
    const select: QuerySelect[] = [
      { field: "contributions.amount", agg: "sum", as: "amt" },
    ];
    expect(restrictedResponseKeys(undefined, select)).toEqual([]);
    expect(restrictedResponseKeys(restrictedRegistry, select)).toEqual([]);
  });
});

describe("omitResponseColumns", () => {
  const response: QueryResponse = {
    columns: [
      { key: "geoid", type: "geoid" },
      { key: "amt", type: "money" },
      { key: "dn", type: "string" },
    ],
    rows: [
      { geoid: "48453", amt: 100, dn: "Jane Doe" },
      { geoid: "48029", amt: 200, dn: "John Roe" },
    ],
    total: 2,
  };

  it("drops the given keys from both columns and every row", () => {
    const gated = omitResponseColumns(response, ["dn"]);
    expect(gated.columns.map((c) => c.key)).toEqual(["geoid", "amt"]);
    for (const row of gated.rows) {
      expect("dn" in row).toBe(false);
    }
    expect(gated.total).toBe(2);
    // Original is not mutated.
    expect(response.columns.map((c) => c.key)).toEqual(["geoid", "amt", "dn"]);
    expect("dn" in response.rows[0]!).toBe(true);
  });

  it("returns the response unchanged for an empty key list", () => {
    expect(omitResponseColumns(response, [])).toBe(response);
  });
});

// A bare/unprefixed select field must NOT dodge the omit set.
// Registry field ids are subject-prefixed ("committee.donor_name"), but a
// host adapter may send the bare id on the wire; a crafted
// AgentPage dataset with `select[].field = "donor_name"` (bare) was invisible to
// the old exact-string-equality check and fetched the real restricted value.
const prefixedRestrictedRegistry: Registry = {
  vocabularyVersion: "civic-ontology/1.x",
  fields: [
    {
      id: "committee.total_receipts",
      label: "Total receipts",
      type: "money",
      aggregations: ["sum"],
      levels: ["committee"],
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
      levels: ["committee"],
      vintages: ["2024"],
      temporal: "none",
      suppressionClass: "restricted",
      provenance: "mock",
    },
  ],
  dimensions: [],
};

describe("restrictedResponseKeys bare-field bypass", () => {
  it("catches a restricted field referenced by its BARE (unprefixed) id", () => {
    const select: QuerySelect[] = [
      { field: "total_receipts", agg: "sum", as: "receipts" },
      // Bare id, not the canonical "committee.donor_name" -- this is the bypass.
      { field: "donor_name", agg: "value", as: "leaked" },
    ];
    expect(restrictedResponseKeys(prefixedRestrictedRegistry, select)).toEqual([
      "leaked",
    ]);
  });

  it("still catches the canonical subject-prefixed id", () => {
    const select: QuerySelect[] = [
      { field: "committee.donor_name", agg: "value", as: "dn" },
    ];
    expect(restrictedResponseKeys(prefixedRestrictedRegistry, select)).toEqual([
      "dn",
    ]);
  });

  it("catches a bare id aliased to a non-canonical key too (combined non-canonical alias + bare id)", () => {
    const select: QuerySelect[] = [
      { field: "donor_name", agg: "value", as: "x1" },
      { field: "committee.donor_name", agg: "value", as: "x2" },
    ];
    expect(
      restrictedResponseKeys(prefixedRestrictedRegistry, select).sort(),
    ).toEqual(["x1", "x2"]);
  });

  it("leaves a genuinely non-restricted bare field alone", () => {
    const select: QuerySelect[] = [
      { field: "total_receipts", agg: "sum", as: "receipts" },
    ];
    expect(restrictedResponseKeys(prefixedRestrictedRegistry, select)).toEqual(
      [],
    );
  });
});

// Soft-render scope ("honor suppression classes (hide/bucket/soft-render)")
// -- a "bucketed"
// field is a different suppression class from "restricted" and is never
// hidden; it is marked for soft-render instead. Mirrors the exact
// bare/canonical/non-canonical-alias matrix restrictedResponseKeys is tested
// against above.
const bucketedRegistry: Registry = {
  vocabularyVersion: "civic-ontology/1.x",
  fields: [
    {
      id: "committee.total_receipts",
      label: "Total receipts",
      type: "money",
      aggregations: ["sum"],
      levels: ["committee"],
      vintages: ["2024"],
      temporal: "cycle",
      suppressionClass: "public",
      provenance: "mock",
    },
    {
      id: "committee.small_donor_count",
      label: "Small-donor count",
      type: "count",
      aggregations: ["sum"],
      levels: ["committee"],
      vintages: ["2024"],
      temporal: "cycle",
      suppressionClass: "bucketed",
      provenance: "mock",
    },
  ],
  dimensions: [],
};

describe("softRenderResponseKeys", () => {
  it("returns the response key of a bucketed field under its canonical alias", () => {
    const select: QuerySelect[] = [
      { field: "committee.small_donor_count", agg: "sum", as: "small_donors" },
    ];
    expect(softRenderResponseKeys(bucketedRegistry, select)).toEqual([
      "small_donors",
    ]);
  });

  it("catches a bucketed field aliased to a non-canonical key", () => {
    const select: QuerySelect[] = [
      { field: "committee.small_donor_count", agg: "sum", as: "x" },
    ];
    expect(softRenderResponseKeys(bucketedRegistry, select)).toEqual(["x"]);
  });

  it("catches a bucketed field referenced by its BARE (unprefixed) id", () => {
    const select: QuerySelect[] = [
      { field: "small_donor_count", agg: "sum", as: "small_donors" },
    ];
    expect(softRenderResponseKeys(bucketedRegistry, select)).toEqual([
      "small_donors",
    ]);
  });

  it("leaves a public field alone -- not everything is bucketed", () => {
    const select: QuerySelect[] = [
      { field: "committee.total_receipts", agg: "sum", as: "receipts" },
    ];
    expect(softRenderResponseKeys(bucketedRegistry, select)).toEqual([]);
  });

  it("leaves a restricted field alone -- bucketed and restricted are different classes", () => {
    const select: QuerySelect[] = [
      { field: "donor_name", agg: "value", as: "leaked" },
    ];
    expect(softRenderResponseKeys(prefixedRestrictedRegistry, select)).toEqual(
      [],
    );
  });

  it("returns nothing when the registry is unknown", () => {
    const select: QuerySelect[] = [
      { field: "committee.small_donor_count", agg: "sum", as: "x" },
    ];
    expect(softRenderResponseKeys(undefined, select)).toEqual([]);
  });
});

// A `where` predicate on a restricted field is a suppression-
// bypass oracle -- an un-entitled viewer who cannot SELECT the field can filter
// on it and binary-search its value from result count. It must be stripped
// wherever the select-side gate applies.
describe("omitRestrictedWhere", () => {
  it("removes a restricted leaf referenced by its bare id", () => {
    const where: QueryGroup = {
      combinator: "and",
      rules: [
        { field: "total_receipts", operator: ">", value: 0 },
        { field: "donor_name", operator: "=", value: 42 },
      ],
    };
    const pruned = omitRestrictedWhere(where, prefixedRestrictedRegistry);
    expect(pruned).toEqual({
      combinator: "and",
      rules: [{ field: "total_receipts", operator: ">", value: 0 }],
    });
  });

  it("removes a restricted leaf referenced by its canonical prefixed id", () => {
    const where: QueryGroup = {
      combinator: "and",
      rules: [{ field: "committee.donor_name", operator: "=", value: 7 }],
    };
    expect(omitRestrictedWhere(where, prefixedRestrictedRegistry)).toEqual({
      combinator: "and",
      rules: [],
    });
  });

  it("prunes restricted leaves at any nesting depth", () => {
    const where: QueryGroup = {
      combinator: "and",
      rules: [
        { field: "total_receipts", operator: ">", value: 0 },
        {
          combinator: "or",
          rules: [
            { field: "donor_name", operator: "=", value: 1 },
            { field: "total_receipts", operator: "<", value: 100 },
          ],
        },
      ],
    };
    expect(omitRestrictedWhere(where, prefixedRestrictedRegistry)).toEqual({
      combinator: "and",
      rules: [
        { field: "total_receipts", operator: ">", value: 0 },
        {
          combinator: "or",
          rules: [{ field: "total_receipts", operator: "<", value: 100 }],
        },
      ],
    });
  });

  it("returns the where unchanged when registry or where is absent", () => {
    const where: QueryGroup = {
      combinator: "and",
      rules: [{ field: "donor_name", operator: "=", value: 1 }],
    };
    expect(omitRestrictedWhere(where, undefined)).toBe(where);
    expect(omitRestrictedWhere(undefined, prefixedRestrictedRegistry)).toBe(
      undefined,
    );
  });
});

describe("specFromParts strips restricted where when hideRestricted", () => {
  const where: QueryGroup = {
    combinator: "and",
    rules: [{ field: "donor_name", operator: "=", value: 42 }],
  };

  it("drops a restricted-field predicate for an un-entitled viewer", () => {
    const spec = specFromParts({
      registry: prefixedRestrictedRegistry,
      geography: { level: "committee", vintage: "2024" },
      where,
      hideRestricted: true,
    });
    // Nothing meaningful survives the prune, so no `where` reaches the wire.
    expect(spec.where).toBeUndefined();
    // And the restricted field is not selected either.
    expect(spec.select.some((s) => s.field === "committee.donor_name")).toBe(
      false,
    );
  });

  it("keeps a restricted-field predicate for an entitled viewer", () => {
    const spec = specFromParts({
      registry: prefixedRestrictedRegistry,
      geography: { level: "committee", vintage: "2024" },
      where,
      hideRestricted: false,
    });
    expect(spec.where).toEqual(where);
  });

  it("keeps a non-restricted predicate even for an un-entitled viewer", () => {
    const spec = specFromParts({
      registry: prefixedRestrictedRegistry,
      geography: { level: "committee", vintage: "2024" },
      where: {
        combinator: "and",
        rules: [{ field: "total_receipts", operator: ">", value: 0 }],
      },
      hideRestricted: true,
    });
    expect(spec.where).toEqual({
      combinator: "and",
      rules: [{ field: "total_receipts", operator: ">", value: 0 }],
    });
  });
});

describe("withRestrictedWhereOmitted (AgentPage untrusted-dataset path)", () => {
  it("strips restricted predicates and drops an emptied where", () => {
    const spec: QuerySpec = {
      select: [{ field: "committee.donor_name", agg: "value", as: "dn" }],
      geography: { level: "committee", vintage: "2024" },
      grain: [],
      where: {
        combinator: "and",
        rules: [{ field: "donor_name", operator: "=", value: 1 }],
      },
    };
    const out = withRestrictedWhereOmitted(spec, prefixedRestrictedRegistry);
    expect(out.where).toBeUndefined();
  });

  it("keeps a surviving non-restricted predicate", () => {
    const spec: QuerySpec = {
      select: [{ field: "committee.total_receipts", agg: "sum", as: "r" }],
      geography: { level: "committee", vintage: "2024" },
      grain: [],
      where: {
        combinator: "and",
        rules: [
          { field: "total_receipts", operator: ">", value: 0 },
          { field: "donor_name", operator: "=", value: 1 },
        ],
      },
    };
    const out = withRestrictedWhereOmitted(spec, prefixedRestrictedRegistry);
    expect(out.where).toEqual({
      combinator: "and",
      rules: [{ field: "total_receipts", operator: ">", value: 0 }],
    });
  });

  it("returns the spec unchanged when it has no where", () => {
    const spec: QuerySpec = {
      select: [{ field: "committee.total_receipts", agg: "sum", as: "r" }],
      geography: { level: "committee", vintage: "2024" },
      grain: [],
    };
    expect(withRestrictedWhereOmitted(spec, prefixedRestrictedRegistry)).toBe(
      spec,
    );
  });
});

describe("omitRestrictedSelect", () => {
  it("removes a restricted entry referenced by its bare id", () => {
    const select: QuerySelect[] = [
      { field: "total_receipts", agg: "sum", as: "r" },
      { field: "donor_name", agg: "value", as: "dn" },
    ];
    expect(omitRestrictedSelect(select, prefixedRestrictedRegistry)).toEqual([
      { field: "total_receipts", agg: "sum", as: "r" },
    ]);
  });

  it("removes a restricted entry referenced by its canonical prefixed id", () => {
    const select: QuerySelect[] = [
      { field: "committee.total_receipts", agg: "sum", as: "r" },
      { field: "committee.donor_name", agg: "value", as: "dn" },
    ];
    expect(omitRestrictedSelect(select, prefixedRestrictedRegistry)).toEqual([
      { field: "committee.total_receipts", agg: "sum", as: "r" },
    ]);
  });

  it("returns an empty array when every entry is restricted", () => {
    const select: QuerySelect[] = [
      { field: "donor_name", agg: "value", as: "dn" },
    ];
    expect(omitRestrictedSelect(select, prefixedRestrictedRegistry)).toEqual(
      [],
    );
  });

  it("returns the select unchanged when the registry is unknown", () => {
    const select: QuerySelect[] = [
      { field: "donor_name", agg: "value", as: "dn" },
    ];
    expect(omitRestrictedSelect(select, undefined)).toEqual(select);
  });

  it("leaves a non-restricted select entirely alone", () => {
    const select: QuerySelect[] = [
      { field: "committee.total_receipts", agg: "sum", as: "r" },
    ];
    expect(omitRestrictedSelect(select, prefixedRestrictedRegistry)).toEqual(
      select,
    );
  });
});

describe("withRestrictedSelectOmitted (AgentPage untrusted-dataset path)", () => {
  it("strips a restricted select entry, keeping the survivor", () => {
    const spec: QuerySpec = {
      select: [
        { field: "committee.total_receipts", agg: "sum", as: "r" },
        { field: "donor_name", agg: "value", as: "dn" },
      ],
      geography: { level: "committee", vintage: "2024" },
      grain: [],
    };
    const out = withRestrictedSelectOmitted(spec, prefixedRestrictedRegistry);
    expect(out.select).toEqual([
      { field: "committee.total_receipts", agg: "sum", as: "r" },
    ]);
  });

  it("empties select rather than dropping the key, when every entry is restricted", () => {
    const spec: QuerySpec = {
      select: [{ field: "donor_name", agg: "value", as: "dn" }],
      geography: { level: "committee", vintage: "2024" },
      grain: [],
    };
    const out = withRestrictedSelectOmitted(spec, prefixedRestrictedRegistry);
    expect(out.select).toEqual([]);
  });

  it("returns the spec unchanged when the registry is unknown", () => {
    const spec: QuerySpec = {
      select: [{ field: "donor_name", agg: "value", as: "dn" }],
      geography: { level: "committee", vintage: "2024" },
      grain: [],
    };
    expect(withRestrictedSelectOmitted(spec, undefined)).toBe(spec);
  });
});

describe("withRestrictedFieldsOmitted (both gates in one call)", () => {
  it("strips restricted entries from BOTH select and where in one call", () => {
    const spec: QuerySpec = {
      select: [
        { field: "committee.total_receipts", agg: "sum", as: "r" },
        { field: "donor_name", agg: "value", as: "dn" },
      ],
      geography: { level: "committee", vintage: "2024" },
      grain: [],
      where: {
        combinator: "and",
        rules: [{ field: "donor_name", operator: "=", value: 1 }],
      },
    };
    const out = withRestrictedFieldsOmitted(spec, prefixedRestrictedRegistry);
    expect(out.select).toEqual([
      { field: "committee.total_receipts", agg: "sum", as: "r" },
    ]);
    expect(out.where).toBeUndefined();
  });

  it("leaves an entitled (unregistered) call's spec fully intact when registry is absent", () => {
    const spec: QuerySpec = {
      select: [{ field: "donor_name", agg: "value", as: "dn" }],
      geography: { level: "committee", vintage: "2024" },
      grain: [],
      where: {
        combinator: "and",
        rules: [{ field: "donor_name", operator: "=", value: 1 }],
      },
    };
    const out = withRestrictedFieldsOmitted(spec, undefined);
    expect(out).toBe(spec);
  });
});
