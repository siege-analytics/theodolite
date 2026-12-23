/* SPDX-License-Identifier: Apache-2.0 */
import type { BasemapId } from "@theodolite/core";

export type { BasemapId };

const URLS: Readonly<Record<Exclude<BasemapId, "none">, string>> = {
  osm: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  "osm-hot": "https://{a-c}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png",
};

export function xyzUrlForBasemap(id: BasemapId): string | undefined {
  if (id === "none") {
    return undefined;
  }
  return URLS[id];
}

export function isBasemapId(value: string): value is BasemapId {
  return value === "osm" || value === "osm-hot" || value === "none";
}
