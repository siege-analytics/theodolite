/* SPDX-License-Identifier: Apache-2.0 */
import type { BasemapId } from "@theodolite/core";
import { isFirstPartyBasemap } from "@theodolite/core";
import { xyzUrlForBasemap } from "@theodolite/geo";
import { applyStyle } from "ol-mapbox-style";
import type BaseLayer from "ol/layer/Base";
import TileLayer from "ol/layer/Tile";
import VectorTileLayer from "ol/layer/VectorTile";
import OSM from "ol/source/OSM";
import XYZ from "ol/source/XYZ";

/**
 * Build the OpenLayers basemap layer for a first-party `vector-style` basemap:
 * a {@link VectorTileLayer} painted from the host's same-origin MapLibre style
 * document via `ol-mapbox-style`. `applyStyle` fetches the style, wires its
 * vector source(s) and paints its layers onto `layer`; it is async, so the
 * layer is returned immediately and draws once the style resolves. A fetch or
 * parse failure is swallowed so the basemap simply stays blank rather than
 * throwing into map init (the thematic overlay is the content, the basemap is a
 * backdrop) -- the same non-fatal posture as the rest of the map path.
 */
function vectorStyleLayer(styleUrl: string): VectorTileLayer {
  const layer = new VectorTileLayer({ declutter: true });
  void applyStyle(layer, styleUrl).catch(() => {});
  return layer;
}

/**
 * The OpenLayers basemap layer for a {@link BasemapId}, or `undefined` when
 * there is none to draw (`"none"`).
 *
 * Shared by every OL map component (`ChoroplethMap`, `VectorOverlayMap`) so the
 * basemap matrix -- built-in OSM, external osm-hot, a host-supplied same-origin
 * first-party raster tileset, and a host-supplied same-origin first-party
 * vector MapLibre style -- is resolved in exactly ONE place and cannot drift
 * between components.
 */
export function basemapTileLayer(basemap: BasemapId): BaseLayer | undefined {
  if (basemap === "none") {
    return undefined;
  }
  // A first-party same-origin basemap the host serves itself. No external tile
  // host is contacted for the embed-validated entry URL (the vector style's own
  // internal tile URLs are the host's concern, authored in its style.json).
  if (isFirstPartyBasemap(basemap)) {
    if (basemap.kind === "vector-style") {
      return vectorStyleLayer(basemap.styleUrl);
    }
    // raster-xyz: same XYZ layer as osm-hot, but the host's own endpoint and
    // attribution (the host bakes brand styling into the tiles it serves).
    return new TileLayer({
      source: new XYZ({
        url: basemap.url,
        ...(basemap.attribution !== undefined
          ? { attributions: basemap.attribution }
          : {}),
      }),
    });
  }
  if (basemap === "osm") {
    return new TileLayer({ source: new OSM() });
  }
  // osm-hot (external).
  const tileUrl = xyzUrlForBasemap(basemap);
  if (tileUrl === undefined) {
    return undefined;
  }
  return new TileLayer({
    source: new XYZ({
      url: tileUrl,
      attributions: "© OpenStreetMap contributors",
    }),
  });
}
