/* SPDX-License-Identifier: Apache-2.0 */
// Opt-in MapLibre GL renderer entry (`@theodolite/react/maplibre`). Kept out of
// the package root so hosts on the OpenLayers default never pull `maplibre-gl`
// into their bundle. See MapLibreChoroplethMap for the equal-area caveat.
export { MapLibreChoroplethMap } from "./MapLibreChoroplethMap";
