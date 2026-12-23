/* SPDX-License-Identifier: Apache-2.0 */
import { describe, expect, it } from "vitest";
import { isBasemapId, xyzUrlForBasemap } from "./basemap";

describe("xyzUrlForBasemap", () => {
  it("returns an OSM template and nothing for none", () => {
    expect(xyzUrlForBasemap("osm")).toContain("openstreetmap.org");
    expect(xyzUrlForBasemap("osm-hot")).toContain("openstreetmap.fr/hot");
    expect(xyzUrlForBasemap("none")).toBeUndefined();
  });

  it("accepts only known ids", () => {
    expect(isBasemapId("osm")).toBe(true);
    expect(isBasemapId("stamen")).toBe(false);
  });
});
