/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Opt-in entry point for the MapLibre-GL choropleth renderer.
 *
 * It is a separate subpath ("@theodolite/react/maplibre"), not part of the
 * main barrel, precisely because importing it loads maplibre-gl (which has
 * top-level module side effects and is a heavy engine). A host selecting the
 * MapLibre renderer imports it here and injects it into `AgentPage`'s
 * `renderer` prop; a host that does not never bundles maplibre-gl.
 */
export { MapLibreChoroplethMap } from "./MapLibreChoroplethMap";
