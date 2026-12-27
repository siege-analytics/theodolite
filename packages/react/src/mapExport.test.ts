// @vitest-environment jsdom
/* SPDX-License-Identifier: Apache-2.0 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  FeatureCollection,
  LayerSpec,
  MapViewSpec,
} from "@theodolite/core";
import {
  buildMapShareLink,
  collectMapCanvases,
  compositeMapCanvas,
  decodeMapViewToken,
  downloadText,
  encodeMapView,
  featureCollectionToGeoJson,
  layersToGeoJson,
  mapGeoJson,
  readMapViewFromUrl,
  triggerDownload,
} from "./mapExport";

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

function containerWithCanvases(
  specs: readonly { width: number; height: number }[],
): HTMLElement {
  const container = document.createElement("div");
  for (const spec of specs) {
    const canvas = document.createElement("canvas");
    canvas.width = spec.width;
    canvas.height = spec.height;
    container.appendChild(canvas);
  }
  document.body.appendChild(container);
  return container;
}

describe("collectMapCanvases", () => {
  it("returns non-zero-size canvases in DOM order and skips blank ones", () => {
    const container = containerWithCanvases([
      { width: 800, height: 600 },
      { width: 0, height: 0 },
      { width: 800, height: 600 },
    ]);
    const canvases = collectMapCanvases(container);
    expect(canvases).toHaveLength(2);
    expect(canvases.every((c) => c.width === 800)).toBe(true);
  });

  it("returns an empty array when no canvas has rendered", () => {
    expect(collectMapCanvases(document.createElement("div"))).toEqual([]);
  });
});

describe("compositeMapCanvas", () => {
  it("throws when nothing has rendered", () => {
    expect(() => compositeMapCanvas(document.createElement("div"))).toThrow(
      /No rendered map canvas/,
    );
  });

  it("throws a clear error when a 2D context is unavailable (jsdom)", () => {
    // jsdom's canvas has no real 2D context, so this exercises the ctx guard
    // (the real pixel compositing is covered by the #45-style e2e).
    const container = containerWithCanvases([{ width: 800, height: 600 }]);
    expect(() => compositeMapCanvas(container)).toThrow(/2D context/);
  });
});

describe("GeoJSON export", () => {
  const featureCollection: FeatureCollection = {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        id: "48001",
        properties: { name: "Anderson" },
        geometry: { type: "Point", coordinates: [-95.6, 31.8] },
      },
    ],
  };

  it("serializes a choropleth FeatureCollection verbatim", () => {
    const parsed = JSON.parse(featureCollectionToGeoJson(featureCollection));
    expect(parsed.type).toBe("FeatureCollection");
    expect(parsed.features).toHaveLength(1);
    expect(parsed.features[0].id).toBe("48001");
  });

  it("normalizes Feature / FeatureCollection / bare Geometry layers and tags each feature", () => {
    const layers: LayerSpec[] = [
      {
        id: "pin",
        label: "Store",
        kind: "point",
        geojson: {
          type: "Feature",
          geometry: { type: "Point", coordinates: [0, 0] },
          properties: { n: 1 },
        },
      },
      {
        id: "bare",
        label: "Bare geom",
        kind: "polygon",
        geojson: { type: "Point", coordinates: [1, 1] },
      },
      {
        id: "coll",
        label: "Collection",
        kind: "point",
        geojson: {
          type: "FeatureCollection",
          features: [
            {
              type: "Feature",
              geometry: { type: "Point", coordinates: [2, 2] },
              properties: {},
            },
            {
              type: "Feature",
              geometry: { type: "Point", coordinates: [3, 3] },
              properties: {},
            },
          ],
        },
      },
    ];
    const parsed = JSON.parse(layersToGeoJson(layers));
    expect(parsed.type).toBe("FeatureCollection");
    // 1 (pin) + 1 (bare) + 2 (collection) = 4
    expect(parsed.features).toHaveLength(4);
    expect(parsed.features[0].properties).toMatchObject({
      n: 1,
      theodoliteLayerId: "pin",
      theodoliteLayerLabel: "Store",
      theodoliteLayerKind: "point",
    });
    expect(parsed.features[1].properties.theodoliteLayerId).toBe("bare");
    expect(parsed.features[3].properties.theodoliteLayerId).toBe("coll");
  });

  it("mapGeoJson merges choropleth features and overlay layers", () => {
    const text = mapGeoJson({
      features: featureCollection,
      layers: [
        {
          id: "pin",
          label: "Store",
          kind: "point",
          geojson: { type: "Point", coordinates: [0, 0] },
        },
      ],
    });
    const parsed = JSON.parse(text ?? "null");
    expect(parsed.features).toHaveLength(2);
    expect(parsed.features[0].properties.theodoliteLayerKind).toBe(
      "choropleth",
    );
    expect(parsed.features[1].properties.theodoliteLayerId).toBe("pin");
  });

  it("mapGeoJson returns undefined when neither features nor layers are given", () => {
    expect(mapGeoJson({})).toBeUndefined();
  });
});

describe("share-link codec", () => {
  const view: MapViewSpec = {
    basemap: "osm",
    zoom: 7,
    measureKey: "receipts",
    center: [-97.7, 30.3],
  };

  it("round-trips a MapViewSpec through encode/decode", () => {
    const decoded = decodeMapViewToken(encodeMapView(view));
    expect(decoded).toEqual(view);
  });

  it("returns undefined for a malformed token or non-view payload", () => {
    expect(decodeMapViewToken("!!!not-base64!!!")).toBeUndefined();
    // Valid base64url JSON, but no basemap -> fails mapViewSpecFromUnknown.
    expect(decodeMapViewToken(encodeAnything({ zoom: 3 }))).toBeUndefined();
  });

  it("drops an invalid center when decoding (validator gate)", () => {
    const decoded = decodeMapViewToken(
      encodeAnything({ basemap: "osm", center: [1] }),
    );
    expect(decoded).toEqual({ basemap: "osm" });
  });

  it("builds and reads a share link via its URL param", () => {
    const link = buildMapShareLink("https://pages.example/report", view);
    expect(link).toContain("mapView=");
    expect(readMapViewFromUrl(link)).toEqual(view);
  });

  it("returns undefined reading a URL with no share param", () => {
    expect(readMapViewFromUrl("https://pages.example/report")).toBeUndefined();
  });
});

describe("download helpers", () => {
  it("triggerDownload creates, clicks and revokes an object URL", () => {
    const created: string[] = [];
    const revoked: string[] = [];
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: vi.fn(() => {
        created.push("blob:x");
        return "blob:x";
      }),
      revokeObjectURL: vi.fn((url: string) => revoked.push(url)),
    });
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    downloadText('{"a":1}', "data.geojson", "application/geo+json");

    expect(click).toHaveBeenCalledTimes(1);
    expect(created).toHaveLength(1);
    expect(revoked).toEqual(["blob:x"]);
  });

  it("triggerDownload revokes even if the click throws", () => {
    const revoked: string[] = [];
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: vi.fn(() => "blob:y"),
      revokeObjectURL: vi.fn((url: string) => revoked.push(url)),
    });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {
      throw new Error("boom");
    });
    expect(() => triggerDownload(new Blob(["x"]), "f.txt")).toThrow(/boom/);
    expect(revoked).toEqual(["blob:y"]);
  });
});

/** Encode an arbitrary (possibly-invalid) payload the same way encodeMapView
 *  does, to exercise the decode validator on non-conforming input. */
function encodeAnything(payload: unknown): string {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}
