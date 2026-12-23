/* SPDX-License-Identifier: Apache-2.0 */
import type {
  FeatureCollection,
  FeatureGeometry,
  QueryCell,
  QueryResponse,
} from "@theodolite/core";

export interface ExportedFeature {
  readonly type: "Feature";
  readonly id: string;
  readonly geometry: FeatureGeometry | null;
  readonly properties: Readonly<Record<string, QueryCell>>;
}

export interface ExportedFeatureCollection {
  readonly type: "FeatureCollection";
  readonly features: readonly ExportedFeature[];
}

function geometryByGeoid(
  features: FeatureCollection | undefined,
): Map<string, FeatureGeometry> {
  const geometries = new Map<string, FeatureGeometry>();
  for (const feature of features?.features ?? []) {
    geometries.set(String(feature.id), feature.geometry);
    const geoid = feature.properties["geoid"];
    if (typeof geoid === "string") {
      geometries.set(geoid, feature.geometry);
    }
  }
  return geometries;
}

export function featureCollectionFromResponse(
  response: QueryResponse,
  features?: FeatureCollection,
  omitKeys: readonly string[] = [],
): ExportedFeatureCollection {
  const skip = new Set(omitKeys);
  const keys = response.columns
    .map((column) => column.key)
    .filter((key) => !skip.has(key));
  const geometries = geometryByGeoid(features);
  return {
    type: "FeatureCollection",
    features: response.rows.flatMap((row) => {
      const geoid = row["geoid"];
      if (typeof geoid !== "string") {
        return [];
      }
      const properties: Record<string, QueryCell> = {};
      for (const key of keys) {
        const value = row[key];
        if (value !== undefined) {
          properties[key] = value;
        }
      }
      return [
        {
          type: "Feature",
          id: geoid,
          geometry: geometries.get(geoid) ?? null,
          properties,
        },
      ];
    }),
  };
}
