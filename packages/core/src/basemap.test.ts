/* SPDX-License-Identifier: Apache-2.0 */
import { describe, expect, it } from "vitest";
import {
  basemapFromUnknown,
  isFirstPartyBasemap,
  isSameOriginTileUrl,
} from "./basemap";

describe("isSameOriginTileUrl", () => {
  it("accepts root-relative templates", () => {
    expect(isSameOriginTileUrl("/basemap/{z}/{x}/{y}.png")).toBe(true);
    expect(isSameOriginTileUrl("/tiles/style/{z}/{x}/{y}.pbf")).toBe(true);
  });

  it("rejects external and protocol-relative URLs (the first-party guard)", () => {
    expect(isSameOriginTileUrl("https://tile.external/{z}/{x}/{y}.png")).toBe(
      false,
    );
    expect(isSameOriginTileUrl("http://tile.external/{z}/{x}/{y}.png")).toBe(
      false,
    );
    // Protocol-relative resolves to an external origin -- must be rejected.
    expect(isSameOriginTileUrl("//tile.external/{z}/{x}/{y}.png")).toBe(false);
    // Not root-relative.
    expect(isSameOriginTileUrl("basemap/{z}/{x}/{y}.png")).toBe(false);
    expect(isSameOriginTileUrl("")).toBe(false);
  });
});

describe("isFirstPartyBasemap", () => {
  it("accepts a well-formed same-origin raster basemap", () => {
    expect(
      isFirstPartyBasemap({
        kind: "raster-xyz",
        url: "/basemap/{z}/{x}/{y}.png",
      }),
    ).toBe(true);
    expect(
      isFirstPartyBasemap({
        kind: "raster-xyz",
        url: "/basemap/{z}/{x}/{y}.png",
        attribution: "© Acme",
      }),
    ).toBe(true);
  });

  it("accepts a well-formed same-origin vector-style basemap", () => {
    expect(
      isFirstPartyBasemap({
        kind: "vector-style",
        styleUrl: "/static/basemap/style.json",
      }),
    ).toBe(true);
    expect(
      isFirstPartyBasemap({
        kind: "vector-style",
        styleUrl: "/static/basemap/style.json",
        attribution: "© OpenStreetMap contributors (ODbL)",
      }),
    ).toBe(true);
  });

  it("rejects a vector-style basemap with an external or missing styleUrl", () => {
    expect(
      isFirstPartyBasemap({
        kind: "vector-style",
        styleUrl: "https://external.example/style.json",
      }),
    ).toBe(false);
    expect(
      isFirstPartyBasemap({
        kind: "vector-style",
        styleUrl: "//external.example/style.json",
      }),
    ).toBe(false);
    // A raster `url` does not satisfy the vector-style shape.
    expect(
      isFirstPartyBasemap({
        kind: "vector-style",
        url: "/basemap/{z}/{x}/{y}.png",
      }),
    ).toBe(false);
  });

  it("rejects malformed or external objects", () => {
    expect(isFirstPartyBasemap(null)).toBe(false);
    expect(isFirstPartyBasemap("osm")).toBe(false);
    expect(isFirstPartyBasemap({ kind: "raster-xyz" })).toBe(false);
    expect(isFirstPartyBasemap({ url: "/basemap/{z}/{x}/{y}.png" })).toBe(
      false,
    );
    expect(
      isFirstPartyBasemap({ kind: "vector", url: "/basemap/{z}/{x}/{y}.png" }),
    ).toBe(false);
    // External URL must not pass even with the right shape.
    expect(
      isFirstPartyBasemap({
        kind: "raster-xyz",
        url: "https://tile.external/{z}/{x}/{y}.png",
      }),
    ).toBe(false);
    // Non-string attribution.
    expect(
      isFirstPartyBasemap({
        kind: "raster-xyz",
        url: "/basemap/{z}/{x}/{y}.png",
        attribution: 42,
      }),
    ).toBe(false);
  });
});

describe("basemapFromUnknown", () => {
  it("passes through the built-in string ids", () => {
    expect(basemapFromUnknown("osm")).toBe("osm");
    expect(basemapFromUnknown("osm-hot")).toBe("osm-hot");
    expect(basemapFromUnknown("none")).toBe("none");
  });

  it("reconstructs a first-party basemap from only its known fields", () => {
    const result = basemapFromUnknown({
      kind: "raster-xyz",
      url: "/basemap/{z}/{x}/{y}.png",
      attribution: "© Acme",
      // An untrusted extra key must NOT survive into the validated spec.
      evil: "drop-me",
    });
    expect(result).toEqual({
      kind: "raster-xyz",
      url: "/basemap/{z}/{x}/{y}.png",
      attribution: "© Acme",
    });
    expect((result as Record<string, unknown>)["evil"]).toBeUndefined();
  });

  it("reconstructs a vector-style basemap from only its known fields", () => {
    const result = basemapFromUnknown({
      kind: "vector-style",
      styleUrl: "/static/basemap/style.json",
      attribution: "© OpenStreetMap contributors (ODbL)",
      evil: "drop-me",
    });
    expect(result).toEqual({
      kind: "vector-style",
      styleUrl: "/static/basemap/style.json",
      attribution: "© OpenStreetMap contributors (ODbL)",
    });
    expect((result as Record<string, unknown>)["evil"]).toBeUndefined();
  });

  it("rejects a vector-style basemap with an external styleUrl", () => {
    expect(
      basemapFromUnknown({
        kind: "vector-style",
        styleUrl: "https://external.example/style.json",
      }),
    ).toBeUndefined();
  });

  it("omits attribution when absent rather than setting it undefined", () => {
    expect(
      basemapFromUnknown({
        kind: "raster-xyz",
        url: "/basemap/{z}/{x}/{y}.png",
      }),
    ).toEqual({ kind: "raster-xyz", url: "/basemap/{z}/{x}/{y}.png" });
  });

  it("rejects an external-URL object and junk (returns undefined)", () => {
    expect(
      basemapFromUnknown({
        kind: "raster-xyz",
        url: "https://tile.external/{z}/{x}/{y}.png",
      }),
    ).toBeUndefined();
    expect(basemapFromUnknown("stamen")).toBeUndefined();
    expect(basemapFromUnknown(undefined)).toBeUndefined();
    expect(basemapFromUnknown({})).toBeUndefined();
  });
});
