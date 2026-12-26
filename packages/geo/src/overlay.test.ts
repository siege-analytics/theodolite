/* SPDX-License-Identifier: Apache-2.0 */
import { describe, expect, it } from "vitest";

import type { LayerSpec } from "@theodolite/core";
import {
  initialLayerVisibility,
  layerRenderState,
  resolveLayerStyle,
  swatchColorForLayer,
  toggleLayerVisibility,
  vectorOverlayLegendModel,
} from "./overlay";

const pin: LayerSpec = {
  id: "pin",
  label: "Store",
  kind: "point",
  geojson: {
    type: "Feature",
    geometry: { type: "Point", coordinates: [-97.74, 30.27] },
    properties: {},
  },
};

const catchment: LayerSpec = {
  id: "catchment",
  label: "Trade area",
  kind: "polygon",
  geojson: {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [0, 0],
              [0, 1],
              [1, 1],
              [0, 0],
            ],
          ],
        },
        properties: {},
      },
    ],
  },
};

describe("layerRenderState", () => {
  it("is ready for a feature with a non-empty geometry", () => {
    expect(layerRenderState(pin)).toBe("ready");
    expect(layerRenderState(catchment)).toBe("ready");
  });

  it("is ready for a bare geometry object", () => {
    expect(
      layerRenderState({ geojson: { type: "Point", coordinates: [1, 2] } }),
    ).toBe("ready");
  });

  it("is empty for a well-formed FeatureCollection with no features", () => {
    expect(
      layerRenderState({
        geojson: { type: "FeatureCollection", features: [] },
      }),
    ).toBe("empty");
  });

  it("is empty for a feature whose geometry is null", () => {
    expect(
      layerRenderState({
        geojson: { type: "Feature", geometry: null, properties: {} },
      }),
    ).toBe("empty");
  });

  it("is empty for a geometry with empty coordinates", () => {
    expect(
      layerRenderState({ geojson: { type: "Polygon", coordinates: [] } }),
    ).toBe("empty");
  });

  // Tamper: a layer that cannot be drawn must report "failed", never a silent
  // pass -- it is the input that drives the legend's "could not be drawn" note.
  it("is failed for missing / malformed geojson", () => {
    expect(layerRenderState({ geojson: undefined })).toBe("failed");
    expect(layerRenderState({ geojson: null })).toBe("failed");
    expect(layerRenderState({ geojson: "not json" })).toBe("failed");
    expect(layerRenderState({ geojson: { type: "Nonsense" } })).toBe("failed");
    expect(layerRenderState({ geojson: { type: "FeatureCollection" } })).toBe(
      "failed",
    );
  });
});

describe("resolveLayerStyle", () => {
  it("fills neutral per-kind defaults when style is absent", () => {
    expect(resolveLayerStyle("point")).toMatchObject({ pointRadius: 7 });
    expect(resolveLayerStyle("line").strokeWidth).toBe(3);
    expect(resolveLayerStyle("polygon").strokeWidth).toBe(1);
  });

  it("overlays explicit style over defaults", () => {
    const resolved = resolveLayerStyle("polygon", {
      fill: "#abc",
      dashed: true,
    });
    expect(resolved.fill).toBe("#abc");
    expect(resolved.dashed).toBe(true);
    // unspecified fields keep the polygon defaults
    expect(resolved.strokeWidth).toBe(1);
  });
});

describe("swatchColorForLayer", () => {
  it("prefers an explicit legendSwatch", () => {
    expect(swatchColorForLayer({ ...pin, legendSwatch: "#ff0000" })).toBe(
      "#ff0000",
    );
  });

  it("derives fill for polygon/point and stroke for line", () => {
    expect(swatchColorForLayer(catchment)).toBe("rgba(29,78,216,0.15)");
    expect(
      swatchColorForLayer({
        id: "road",
        label: "Arterial",
        kind: "line",
        geojson: {
          type: "LineString",
          coordinates: [
            [0, 0],
            [1, 1],
          ],
        },
      }),
    ).toBe("#c2410c");
  });
});

describe("vectorOverlayLegendModel", () => {
  it("emits one row per layer in order, ready rows carry no note", () => {
    const rows = vectorOverlayLegendModel([pin, catchment]);
    expect(rows.map((r) => r.id)).toEqual(["pin", "catchment"]);
    expect(rows.every((r) => r.note === undefined)).toBe(true);
    expect(rows[0]?.state).toBe("ready");
  });

  // Tamper: an empty layer must surface its honest emptyNote, never be dropped.
  it("surfaces a layer's own emptyNote when empty", () => {
    const emptyCatchment: LayerSpec = {
      ...catchment,
      geojson: { type: "FeatureCollection", features: [] },
      emptyNote: "no trade area derived yet",
    };
    const rows = vectorOverlayLegendModel([pin, emptyCatchment]);
    expect(rows).toHaveLength(2); // not dropped
    const row = rows.find((r) => r.id === "catchment");
    expect(row?.state).toBe("empty");
    expect(row?.note).toBe("no trade area derived yet");
  });

  it("falls back to a default note for an empty layer without emptyNote", () => {
    const rows = vectorOverlayLegendModel([
      { ...catchment, geojson: { type: "FeatureCollection", features: [] } },
    ]);
    expect(rows[0]?.note).toBe("no features");
  });

  it("marks a failed layer with a could-not-be-drawn note", () => {
    const rows = vectorOverlayLegendModel([{ ...pin, geojson: null }]);
    expect(rows[0]?.state).toBe("failed");
    expect(rows[0]?.note).toBe("could not be drawn");
  });
});

describe("toggleLayerVisibility / initialLayerVisibility", () => {
  it("seeds initial visibility from each layer's visible (default true)", () => {
    const map = initialLayerVisibility([pin, { ...catchment, visible: false }]);
    expect(map.get("pin")).toBe(true);
    expect(map.get("catchment")).toBe(false);
  });

  // Tamper: toggling must actually flip the stored state and not mutate input.
  it("flips a layer's visibility, returning a new map", () => {
    const start = initialLayerVisibility([pin]);
    const next = toggleLayerVisibility(start, "pin");
    expect(next.get("pin")).toBe(false);
    expect(start.get("pin")).toBe(true); // original untouched
    expect(toggleLayerVisibility(next, "pin").get("pin")).toBe(true);
  });

  it("defaults an absent entry to visible=true then flips to false", () => {
    expect(toggleLayerVisibility(new Map(), "ghost").get("ghost")).toBe(false);
  });
});
