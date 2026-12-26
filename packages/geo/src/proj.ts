/* SPDX-License-Identifier: Apache-2.0 */
import { get as getProjection } from "ol/proj";
import { register } from "ol/proj/proj4";
import proj4 from "proj4";

const CONUS_ALBERS =
  "+proj=aea +lat_0=23 +lon_0=-96 +lat_1=29.5 +lat_2=45.5 +x_0=0 +y_0=0 +datum=NAD83 +units=m +no_defs +type=crs";

/**
 * Web Mercator — the fallback when a requested projection is not registered.
 * It is NOT equal-area, so falling back to it silently distorts area; callers
 * are warned when this happens (see {@link ensureEqualArea}).
 */
const WEB_MERCATOR = "EPSG:3857";

let registered = false;
const warned = new Set<string>();

/**
 * Register the equal-area projection(s) theodolite ships (CONUS Albers,
 * `EPSG:5070`) with OpenLayers' proj4 bridge, and RESOLVE the requested `code`
 * to a projection OpenLayers actually knows.
 *
 * Previously this registered `EPSG:5070` and returned `code` **unchanged** — so
 * an unknown/untrusted `projectionCode` (the field is only string-validated on
 * the untrusted spec path) flowed to the caller, whose `getProjection(code) ??
 * getProjection("EPSG:3857")` then **silently** fell back to Web Mercator. For
 * a geospatial-analytics product that is a silent area distortion with no
 * signal (arch-review #44).
 *
 * Now it fails LOUD: if `code` does not resolve, it warns once per code and
 * returns the explicit Web Mercator fallback. The return value is guaranteed to
 * resolve via `ol/proj`'s `get`, so the fallback is centralized here rather than
 * happening invisibly at each call site. Known/registered codes (e.g.
 * `EPSG:5070`, `EPSG:4326`, `EPSG:3857`) are returned unchanged.
 */
export function ensureEqualArea(code: string): string {
  if (!registered) {
    proj4.defs("EPSG:5070", CONUS_ALBERS);
    register(proj4);
    registered = true;
  }
  if (getProjection(code)) {
    return code;
  }
  if (!warned.has(code)) {
    warned.add(code);
    console.warn(
      `[theodolite] projection "${code}" is not registered; falling back to ` +
        `${WEB_MERCATOR} (Web Mercator). Areas will NOT be equal-area. Register ` +
        `the projection (proj4.defs + register) or use EPSG:5070.`,
    );
  }
  return WEB_MERCATOR;
}
