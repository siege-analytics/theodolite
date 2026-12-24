// @vitest-environment jsdom
/* SPDX-License-Identifier: Apache-2.0 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { act, cleanup, render } from "@testing-library/react";
import type { FeatureCollection, QueryResponse } from "@theodolite/core";
import type { ChoroplethMapProps } from "./renderer";

// maplibre-gl needs WebGL + Workers (window.URL.createObjectURL), neither of
// which jsdom provides -- so the engine is mocked. The mock records what the
// component asks the engine to do (sources, layers, paint, fit) so we can
// prove MapLibreChoroplethMap builds a REAL data-driven choropleth, not a
// placeholder. The one real render path (an actual WebGL map) is proven in
// the playground, not here.
const engine = vi.hoisted(() => {
  const addSource = vi.fn();
  const addLayer = vi.fn();
  const fitBounds = vi.fn();
  const setData = vi.fn();
  let loadHandler: (() => void) | undefined;
  class FakeMap {
    on(event: string, handler: () => void): this {
      if (event === "load") {
        loadHandler = handler;
      }
      return this;
    }
    addSource(id: string, source: unknown): void {
      addSource(id, source);
    }
    addLayer(layer: unknown): void {
      addLayer(layer);
    }
    getSource(): { setData: typeof setData } {
      return { setData };
    }
    getCanvas(): { style: Record<string, string> } {
      return { style: {} };
    }
    queryRenderedFeatures(): unknown[] {
      return [];
    }
    fitBounds(bounds: unknown, options: unknown): void {
      fitBounds(bounds, options);
    }
    setZoom(): void {}
    remove(): void {}
  }
  class FakePopup {
    setLngLat(): this {
      return this;
    }
    setText(): this {
      return this;
    }
    addTo(): this {
      return this;
    }
    remove(): void {}
  }
  return {
    addSource,
    addLayer,
    fitBounds,
    setData,
    triggerLoad: () => loadHandler?.(),
    FakeMap,
    FakePopup,
  };
});

vi.mock("maplibre-gl", () => ({
  Map: engine.FakeMap,
  Popup: engine.FakePopup,
}));

const { MapLibreChoroplethMap } = await import("./MapLibreChoroplethMap");

afterEach(() => {
  cleanup();
  engine.addSource.mockClear();
  engine.addLayer.mockClear();
  engine.fitBounds.mockClear();
  engine.setData.mockClear();
});

const FALLBACK_FILL = "rgba(255,255,255,0.15)";

// Two counties; only 48001 has a value in the response. A real choropleth
// colours 48001 from the data ramp and leaves 48003 on the no-value fallback,
// so the two fills MUST differ. A vacuous renderer that ignored `response`
// would paint both identically -- the tamper check these tests encode.
const features: FeatureCollection = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      id: "48001",
      properties: { geoid: "48001", name: "Anderson" },
      geometry: { type: "Point", coordinates: [-95.65, 31.81] },
    },
    {
      type: "Feature",
      id: "48003",
      properties: { geoid: "48003", name: "Andrews" },
      geometry: { type: "Point", coordinates: [-102.64, 32.3] },
    },
  ],
};

const response: QueryResponse = {
  columns: [
    { key: "geoid", type: "geoid", level: "county" },
    { key: "receipts", type: "money", level: "county" },
  ],
  rows: [{ geoid: "48001", receipts: 500 }],
  total: 1,
};

interface PaintedData {
  readonly data: {
    readonly features: ReadonlyArray<{
      readonly properties: Record<string, unknown>;
    }>;
  };
}

function renderMap(overrides: Partial<ChoroplethMapProps> = {}): void {
  const props: ChoroplethMapProps = {
    features,
    response,
    projectionCode: "EPSG:3857",
    mapView: { basemap: "osm" },
    ...overrides,
  };
  act(() => {
    render(<MapLibreChoroplethMap {...props} />);
  });
  act(() => {
    engine.triggerLoad();
  });
}

function sourceData(): PaintedData["data"] {
  const call = engine.addSource.mock.calls[0];
  expect(call).toBeDefined();
  return (call?.[1] as PaintedData).data;
}

function fillFor(geoid: string): unknown {
  return sourceData().features.find((f) => f.properties["geoid"] === geoid)
    ?.properties["__fill"];
}

describe("MapLibreChoroplethMap", () => {
  it("adds a geojson source and fill/line/circle layers once the style loads", () => {
    renderMap();
    expect(engine.addSource).toHaveBeenCalledTimes(1);
    expect(engine.addSource.mock.calls[0]?.[0]).toBe("choropleth");
    const layerIds = engine.addLayer.mock.calls.map(
      (c) => (c[0] as { id: string }).id,
    );
    expect(layerIds).toEqual([
      "choropleth-fill",
      "choropleth-line",
      "choropleth-circle",
    ]);
  });

  it("binds the fill paint to the per-feature __fill channel", () => {
    renderMap();
    const fillLayer = engine.addLayer.mock.calls
      .map((c) => c[0] as { id: string; paint: Record<string, unknown> })
      .find((l) => l.id === "choropleth-fill");
    expect(fillLayer?.paint["fill-color"]).toEqual(["get", "__fill"]);
  });

  it("colours a county WITH a value differently from one without (data-driven, not vacuous)", () => {
    renderMap();
    const withValue = fillFor("48001");
    const withoutValue = fillFor("48003");
    expect(withoutValue).toBe(FALLBACK_FILL);
    expect(withValue).not.toBe(FALLBACK_FILL);
    expect(typeof withValue).toBe("string");
  });

  it("thickens the selected county's stroke (selection reaches the paint)", () => {
    renderMap({ selectedGeoid: "48001" });
    const selected = sourceData().features.find(
      (f) => f.properties["geoid"] === "48001",
    );
    const other = sourceData().features.find(
      (f) => f.properties["geoid"] === "48003",
    );
    expect(selected?.properties["__strokeWidth"]).toBe(3);
    expect(selected?.properties["__stroke"]).toBe("#111111");
    expect(other?.properties["__strokeWidth"]).toBe(1);
  });

  it("fits the map to the feature bounds on load", () => {
    renderMap();
    expect(engine.fitBounds).toHaveBeenCalledTimes(1);
    const bounds = engine.fitBounds.mock.calls[0]?.[0] as [
      [number, number],
      [number, number],
    ];
    // [[minX,minY],[maxX,maxY]] spanning the two points' longitudes/latitudes.
    expect(bounds[0][0]).toBeCloseTo(-102.64);
    expect(bounds[1][0]).toBeCloseTo(-95.65);
  });

  it("re-paints via setData (not a rebuild) when the response changes after load", () => {
    let rerender!: (ui: ReactElement) => void;
    act(() => {
      ({ rerender } = render(
        <MapLibreChoroplethMap
          features={features}
          response={response}
          projectionCode="EPSG:3857"
          mapView={{ basemap: "osm" }}
        />,
      ));
    });
    act(() => {
      engine.triggerLoad();
    });
    engine.setData.mockClear();
    engine.addSource.mockClear();

    act(() => {
      rerender(
        <MapLibreChoroplethMap
          features={features}
          response={{ ...response, rows: [{ geoid: "48001", receipts: 999 }] }}
          projectionCode="EPSG:3857"
          mapView={{ basemap: "osm" }}
        />,
      );
    });

    // Same geometry + basemap => no map rebuild; the repaint is a setData.
    expect(engine.addSource).not.toHaveBeenCalled();
    expect(engine.setData).toHaveBeenCalledTimes(1);
    const data = engine.setData.mock.calls[0]?.[0] as PaintedData["data"];
    const painted = data.features.find(
      (f) => f.properties["geoid"] === "48001",
    );
    expect(painted?.properties["__fill"]).not.toBe(FALLBACK_FILL);
  });
});
