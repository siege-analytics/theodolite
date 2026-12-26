/* SPDX-License-Identifier: Apache-2.0 */
import type { BasemapId } from "@theodolite/core";
import { isFirstPartyBasemap } from "@theodolite/core";
import { xyzUrlForBasemap } from "@theodolite/geo";
import TileLayer from "ol/layer/Tile";
import OSM from "ol/source/OSM";
import XYZ from "ol/source/XYZ";

/**
 * The OpenLayers basemap tile layer for a {@link BasemapId}, or `undefined`
 * when there is none to draw (`"none"`, or a basemap with no tile URL).
 *
 * Shared by every OL map component (`ChoroplethMap`, `VectorOverlayMap`) so the
 * basemap matrix -- built-in OSM, external osm-hot, and a host-supplied
 * same-origin first-party raster tileset with its own attribution -- is
 * resolved in exactly ONE place and cannot drift between components.
 */
export function basemapTileLayer(basemap: BasemapId): TileLayer | undefined {
  if (basemap === "none") {
    return undefined;
  }
  const tileUrl = xyzUrlForBasemap(basemap);
  if (tileUrl === undefined) {
    return undefined;
  }
  if (basemap === "osm") {
    return new TileLayer({ source: new OSM() });
  }
  // A first-party same-origin raster tileset: same XYZ layer as osm-hot, but
  // the host's own endpoint and attribution (the host bakes brand styling
  // into the tiles it serves). No external tile host is contacted.
  if (isFirstPartyBasemap(basemap)) {
    return new TileLayer({
      source: new XYZ({
        url: tileUrl,
        ...(basemap.attribution !== undefined
          ? { attributions: basemap.attribution }
          : {}),
      }),
    });
  }
  // osm-hot (external).
  return new TileLayer({
    source: new XYZ({
      url: tileUrl,
      attributions: "© OpenStreetMap contributors",
    }),
  });
}
