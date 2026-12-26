/* SPDX-License-Identifier: Apache-2.0 */
import { describe, expect, it } from "vitest";
import { isBasemapId, xyzUrlForBasemap } from "./basemap";

describe("xyzUrlForBasemap", () => {
  it("returns an OSM template and nothing for none", () => {
    expect(xyzUrlForBasemap("osm")).toContain("openstreetmap.org");
    expect(xyzUrlForBasemap("osm-hot")).toContain("openstreetmap.fr/hot");
    expect(xyzUrlForBasemap("none")).toBeUndefined();
  });

  it("resolves a first-party basemap to its own same-origin url", () => {
    expect(
      xyzUrlForBasemap({ kind: "raster-xyz", url: "/basemap/{z}/{x}/{y}.png" }),
    ).toBe("/basemap/{z}/{x}/{y}.png");
  });

  it("accepts only known string ids (first-party object is not UI-selectable)", () => {
    expect(isBasemapId("osm")).toBe(true);
    expect(isBasemapId("stamen")).toBe(false);
  });
});
