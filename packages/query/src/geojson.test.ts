/* SPDX-License-Identifier: Apache-2.0 */
import { describe, expect, it } from "vitest";
import type { FeatureCollection, QueryResponse } from "@theodolite/core";
import { featureCollectionFromResponse } from "./geojson";

const response: QueryResponse = {
  columns: [
    { key: "geoid", type: "geoid", level: "county" },
    { key: "name", type: "string" },
    { key: "total", type: "money" },
  ],
  rows: [
    { geoid: "48201", name: "Harris", total: 100 },
    { geoid: "48453", name: "Travis", total: 80 },
  ],
  total: 2,
};

const features: FeatureCollection = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      id: "48201",
      properties: { geoid: "48201", name: "Harris" },
      geometry: { type: "Point", coordinates: [-95.3, 29.7] },
    },
  ],
};

describe("featureCollectionFromResponse", () => {
  it("joins geometry by geoid and keeps rows without shapes", () => {
    const collection = featureCollectionFromResponse(response, features);
    expect(collection.features[0]?.geometry).toEqual({
      type: "Point",
      coordinates: [-95.3, 29.7],
    });
    expect(collection.features[1]?.geometry).toBeNull();
    expect(collection.features[0]?.properties["total"]).toBe(100);
  });

  it("omits listed keys from properties", () => {
    const collection = featureCollectionFromResponse(response, features, [
      "total",
    ]);
    expect(collection.features[0]?.properties).toEqual({
      geoid: "48201",
      name: "Harris",
    });
  });
});
