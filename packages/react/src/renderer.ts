/* SPDX-License-Identifier: Apache-2.0 */
import type { ComponentType } from "react";
import type {
  FeatureCollection,
  MapViewSpec,
  QueryResponse,
} from "@theodolite/core";

/**
 * The engine-agnostic prop contract every choropleth renderer implements.
 *
 * Nothing map-engine-typed crosses this seam: `features` is plain GeoJSON
 * (EPSG:4326), `response` is our joined rows, `projectionCode` is a string
 * code, and the interaction callbacks speak only `geoid`. An engine's own
 * types (OpenLayers layers, MapLibre sources, ...) stay entirely inside the
 * implementing component. That is what makes the renderer swappable: a host
 * selects which component fills this contract.
 */
export interface ChoroplethMapProps {
  readonly features: FeatureCollection;
  readonly response: QueryResponse;
  readonly projectionCode: string;
  readonly selectedGeoid?: string | undefined;
  readonly mapView?: MapViewSpec;
  readonly overlayResponse?: QueryResponse;
  readonly overlayTitle?: string;
  readonly onSelect?: (geoid: string | undefined) => void;
}

/**
 * A choropleth renderer is any React component satisfying
 * {@link ChoroplethMapProps}. `ChoroplethMap` (OpenLayers) and
 * `MapLibreChoroplethMap` are the two shipped implementations; a host may
 * also supply its own. AgentPage accepts one as an injected prop (defaulting
 * to the OpenLayers component) rather than resolving an engine by string,
 * so a bundle includes only the engine whose component it actually imports.
 */
export type ChoroplethRenderer = ComponentType<ChoroplethMapProps>;
