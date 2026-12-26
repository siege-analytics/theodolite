/* SPDX-License-Identifier: Apache-2.0 */
import { describe, expect, it } from "vitest";
import { normalizeTigerCounties } from "./tiger";

describe("normalizeTigerCounties", () => {
  it("maps GEOID and BASENAME onto contract features", () => {
    const collection = normalizeTigerCounties({
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: {
            GEOID: "48201",
            BASENAME: "Harris",
            NAME: "Harris County",
          },
          geometry: {
            type: "Polygon",
            coordinates: [
              [
                [-96, 29],
                [-95, 29],
                [-95, 30],
                [-96, 29],
              ],
            ],
          },
        },
      ],
    });
    expect(collection.features).toHaveLength(1);
    expect(collection.features[0]?.properties.geoid).toBe("48201");
    expect(collection.features[0]?.properties.name).toBe("Harris");
    expect(collection.features[0]?.geometry.type).toBe("Polygon");
  });
});
