/* SPDX-License-Identifier: Apache-2.0 */
import type { BasemapId } from "@theodolite/core";
import { isFirstPartyBasemap } from "@theodolite/core";

export type { BasemapId };

const EXTERNAL_URLS: Readonly<Record<"osm" | "osm-hot", string>> = {
  osm: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  "osm-hot": "https://{a-c}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png",
};

/**
 * The XYZ tile-URL template for a basemap, or `undefined` when there is none
 * to render as an XYZ raster layer (`"none"`, or a first-party `vector-style`
 * basemap which is drawn from a MapLibre style, not an XYZ template). A
 * `raster-xyz` {@link FirstPartyBasemap} resolves to its own same-origin `url`;
 * the built-in `osm`/`osm-hot` resolve to their external templates.
 */
export function xyzUrlForBasemap(id: BasemapId): string | undefined {
  if (id === "none") {
    return undefined;
  }
  if (isFirstPartyBasemap(id)) {
    return id.kind === "raster-xyz" ? id.url : undefined;
  }
  return EXTERNAL_URLS[id];
}

/**
 * Whether a STRING is one of the workbench-selectable built-in basemap ids.
 * The first-party object basemap is config-/capabilities-injected, not
 * UI-selectable, so it is intentionally out of scope for this guard (which
 * backs the workbench `<select>`); use `basemapFromUnknown` to validate an
 * arbitrary value that may be a first-party object.
 */
export function isBasemapId(
  value: string,
): value is "osm" | "osm-hot" | "none" {
  return value === "osm" || value === "osm-hot" || value === "none";
}
