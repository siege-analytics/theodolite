/* SPDX-License-Identifier: Apache-2.0 */
import { afterEach, describe, expect, it, vi } from "vitest";
import TileLayer from "ol/layer/Tile";
import VectorTileLayer from "ol/layer/VectorTile";

// Mock ol-mapbox-style so constructing the vector-style basemap does not fire a
// network fetch for the style doc; we only assert WHICH OL layer kind
// basemapTileLayer builds and that the style URL is handed to applyStyle.
const { applyStyleSpy } = vi.hoisted(() => ({
  applyStyleSpy: vi.fn<(...args: unknown[]) => Promise<void>>(() =>
    Promise.resolve(),
  ),
}));
vi.mock("ol-mapbox-style", () => ({
  applyStyle: (...args: unknown[]) => applyStyleSpy(...args),
}));

import { basemapTileLayer } from "./basemapTileLayer";

afterEach(() => {
  applyStyleSpy.mockClear();
});

describe("basemapTileLayer", () => {
  it("returns undefined for 'none'", () => {
    expect(basemapTileLayer("none")).toBeUndefined();
  });

  it("builds a raster TileLayer for the built-in osm basemap", () => {
    expect(basemapTileLayer("osm")).toBeInstanceOf(TileLayer);
  });

  it("builds a raster TileLayer for a first-party raster-xyz basemap", () => {
    const layer = basemapTileLayer({
      kind: "raster-xyz",
      url: "/basemap/{z}/{x}/{y}.png",
    });
    expect(layer).toBeInstanceOf(TileLayer);
  });

  it("builds a VectorTile layer for a first-party vector-style basemap and applies the same-origin style URL", () => {
    const layer = basemapTileLayer({
      kind: "vector-style",
      styleUrl: "/static/basemap/style.json",
    });
    expect(layer).toBeInstanceOf(VectorTileLayer);
    expect(applyStyleSpy).toHaveBeenCalledTimes(1);
    expect(applyStyleSpy.mock.calls[0]?.[0]).toBe(layer);
    expect(applyStyleSpy.mock.calls[0]?.[1]).toBe("/static/basemap/style.json");
  });
});
