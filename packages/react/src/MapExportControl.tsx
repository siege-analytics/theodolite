/* SPDX-License-Identifier: Apache-2.0 */
import type { RefObject } from "react";
import type {
  FeatureCollection,
  LayerSpec,
  MapViewSpec,
} from "@theodolite/core";
import {
  buildMapShareLink,
  downloadMapPdf,
  downloadMapPng,
  downloadText,
  mapGeoJson,
} from "./mapExport";

/**
 * A reusable, component-agnostic export toolbar for the OL map components
 * (#82): Download PNG (composited OL canvas), Download GeoJSON (the host-fed
 * choropleth features and/or overlay layers), and Copy share link (a URL
 * encoding the curated {@link MapViewSpec}).
 *
 * It takes a REF to the map's container `<div>` (the element OL renders its
 * canvases into) plus the plain host data -- it never reaches into the OL `Map`
 * instance, so a host wires it next to `ChoroplethMap`/`VectorOverlayMap`
 * without those components exposing any internal handle.
 */
export function MapExportControl({
  mapContainerRef,
  features,
  layers,
  mapView,
  shareBaseUrl,
  filenameBase = "map",
  onError,
  onShareLink,
}: {
  readonly mapContainerRef: RefObject<HTMLElement | null>;
  readonly features?: FeatureCollection | undefined;
  readonly layers?: readonly LayerSpec[] | undefined;
  readonly mapView?: MapViewSpec | undefined;
  readonly shareBaseUrl?: string | undefined;
  readonly filenameBase?: string;
  readonly onError?: ((message: string) => void) | undefined;
  readonly onShareLink?: ((link: string) => void) | undefined;
}) {
  const hasGeoJson = Boolean(features || (layers && layers.length > 0));
  const canShare = Boolean(mapView && shareBaseUrl);

  function handlePng(): void {
    const container = mapContainerRef.current;
    if (!container) {
      onError?.("The map is not ready to export yet.");
      return;
    }
    try {
      downloadMapPng(container, `${filenameBase}.png`);
    } catch (caught) {
      // Most commonly a tainted-canvas SecurityError from a cross-origin
      // basemap tile drawn without CORS -- surface it instead of swallowing.
      onError?.(caught instanceof Error ? caught.message : String(caught));
    }
  }

  function handlePdf(): void {
    const container = mapContainerRef.current;
    if (!container) {
      onError?.("The map is not ready to export yet.");
      return;
    }
    try {
      downloadMapPdf(container, `${filenameBase}.pdf`);
    } catch (caught) {
      onError?.(caught instanceof Error ? caught.message : String(caught));
    }
  }

  function handleGeoJson(): void {
    const text = mapGeoJson({ features, layers });
    if (!text) {
      onError?.("There is no map data to export.");
      return;
    }
    downloadText(text, `${filenameBase}.geojson`, "application/geo+json");
  }

  function handleShare(): void {
    if (!mapView || !shareBaseUrl) {
      return;
    }
    const link = buildMapShareLink(shareBaseUrl, mapView);
    onShareLink?.(link);
    const clipboard =
      typeof navigator !== "undefined" ? navigator.clipboard : undefined;
    if (clipboard?.writeText) {
      void clipboard.writeText(link).catch((caught: unknown) => {
        onError?.(caught instanceof Error ? caught.message : String(caught));
      });
    }
  }

  return (
    <div className="map-export-control controls">
      <button type="button" className="map-export-png" onClick={handlePng}>
        Download PNG
      </button>
      <button type="button" className="map-export-pdf" onClick={handlePdf}>
        Download PDF
      </button>
      <button
        type="button"
        className="map-export-geojson"
        onClick={handleGeoJson}
        disabled={!hasGeoJson}
      >
        Download GeoJSON
      </button>
      {canShare ? (
        <button
          type="button"
          className="map-export-share"
          onClick={handleShare}
        >
          Copy share link
        </button>
      ) : null}
    </div>
  );
}
