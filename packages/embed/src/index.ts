/* SPDX-License-Identifier: Apache-2.0 */
export {
  mount,
  mountVectorOverlay,
  resolveClient,
  setDataSourceClientFactory,
  type DataSourceClientFactory,
  type MountOptions,
  type VectorOverlayMountOptions,
} from "./mount";
export {
  defineTheodoliteDashboard,
  defineTheodoliteVectorOverlay,
  overlaySpecFromRawJson,
  THEODOLITE_DASHBOARD_TAG,
  THEODOLITE_VECTOR_OVERLAY_TAG,
} from "./element";
export { EMBED_VERSION, THEODOLITE_EMBED_VERSION_MARKER } from "./version";
// #82 map-export primitives, surfaced on the embed bundle so a host consuming
// only the custom elements can still export the map it renders (PNG from the
// OL canvas, overlay/feature GeoJSON, and a share-link encoding the MapViewSpec)
// without pulling in @theodolite/react directly.
export {
  buildMapShareLink,
  collectMapCanvases,
  compositeMapCanvas,
  decodeMapViewToken,
  downloadMapPng,
  downloadText,
  encodeMapView,
  featureCollectionToGeoJson,
  layersToGeoJson,
  mapContainerToPngDataUrl,
  mapGeoJson,
  MAP_VIEW_SHARE_PARAM,
  readMapViewFromUrl,
  triggerDownload,
} from "@theodolite/react";

import {
  defineTheodoliteDashboard,
  defineTheodoliteVectorOverlay,
} from "./element";

// The published bundle can be consumed as `<script type="module" src="...">`
// with no host-page wrapper script (a host template may load it directly)
// -- so registration must happen as an import side
// effect here, not be left for the caller to invoke. defineTheodoliteDashboard()
// is idempotent against re-registration by this same module (checks
// customElements.get() first), but customElements.define() still throws
// synchronously if some other script on the host page already claimed the
// "theodolite-dashboard" tag under a different class -- a module-level
// throw here would abort evaluation of the whole bundle (mount/exports
// included), not just registration. Caught and logged instead, so a tag
// collision degrades to "the custom element doesn't work" rather than
// "nothing in this bundle works."
try {
  defineTheodoliteDashboard();
} catch (error) {
  console.error(
    "theodolite-embed: failed to register <theodolite-dashboard>",
    error,
  );
}

// Registered in its OWN try/catch so a tag collision on one custom element
// never suppresses the other (both degrade independently).
try {
  defineTheodoliteVectorOverlay();
} catch (error) {
  console.error(
    "theodolite-embed: failed to register <theodolite-vector-overlay>",
    error,
  );
}
