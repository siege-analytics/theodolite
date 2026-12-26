/* SPDX-License-Identifier: Apache-2.0 */
import type { FeatureCollection, GeoFeature } from "@theodolite/core";

export const TIGERWEB_COUNTY_QUERY =
  "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/State_County/MapServer/1/query";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function asGeometry(value: unknown): GeoFeature["geometry"] | undefined {
  if (!isRecord(value) || typeof value["type"] !== "string") {
    return undefined;
  }
  if (
    value["type"] === "Polygon" ||
    value["type"] === "MultiPolygon" ||
    value["type"] === "Point"
  ) {
    return value as unknown as GeoFeature["geometry"];
  }
  return undefined;
}

export function normalizeTigerCounties(raw: unknown): FeatureCollection {
  if (
    !isRecord(raw) ||
    raw["type"] !== "FeatureCollection" ||
    !Array.isArray(raw["features"])
  ) {
    throw new Error("TIGERweb did not return a FeatureCollection");
  }
  const features: GeoFeature[] = [];
  for (const item of raw["features"]) {
    if (!isRecord(item)) {
      continue;
    }
    const properties = isRecord(item["properties"]) ? item["properties"] : {};
    const geoid = String(properties["GEOID"] ?? "");
    if (!/^\d{5}$/.test(geoid)) {
      continue;
    }
    const geometry = asGeometry(item["geometry"]);
    if (!geometry) {
      continue;
    }
    const name = String(properties["BASENAME"] ?? properties["NAME"] ?? geoid);
    features.push({
      type: "Feature",
      id: geoid,
      properties: { geoid, name },
      geometry,
    });
  }
  return { type: "FeatureCollection", features };
}

const tigerCache = new Map<string, FeatureCollection>();

export async function fetchTigerCountyBoundaries(
  geoids: readonly string[],
): Promise<FeatureCollection> {
  const safe = geoids.filter((id) => /^\d{5}$/.test(id)).sort();
  const cacheKey = safe.join(",");
  const cached = tigerCache.get(cacheKey);
  if (cached) {
    return cached;
  }
  const url = new URL(TIGERWEB_COUNTY_QUERY);
  url.searchParams.set(
    "where",
    `GEOID IN (${safe.map((id) => `'${id}'`).join(",")})`,
  );
  url.searchParams.set("outFields", "GEOID,NAME,BASENAME");
  url.searchParams.set("returnGeometry", "true");
  url.searchParams.set("outSR", "4326");
  url.searchParams.set("maxAllowableOffset", "0.02");
  url.searchParams.set("f", "geojson");
  const response = await fetch(url);
  const type = response.headers.get("content-type") ?? "";
  const text = await response.text();
  if (!type.includes("json")) {
    throw new Error(
      `TIGERweb returned ${response.status} (${type || "not JSON"})`,
    );
  }
  const collection = normalizeTigerCounties(JSON.parse(text) as unknown);
  tigerCache.set(cacheKey, collection);
  return collection;
}
