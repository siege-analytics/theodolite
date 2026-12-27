/* SPDX-License-Identifier: Apache-2.0 */
import type { FeatureCollection, QueryResponse } from "@theodolite/core";
import {
  csvFromResponse,
  featureCollectionFromResponse,
} from "@theodolite/query";

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * The CSV / GeoJSON export affordance for a {@link QueryResponse}, shared by
 * {@link ResultTable} and the collapsed {@link ResultTopNPanel} so the same
 * download — with the SAME `omitCsvKeys` export gate — is reachable WITHOUT
 * having to expand the panel into a full table first (#4a: the export used to
 * live only inside ResultTable, i.e. one drill-down away on an AgentPage facet).
 *
 * The export gate is `omitCsvKeys` (the host's per-dataset restricted-field omit
 * set): both the CSV and the GeoJSON serialisers drop those keys, so this
 * component can never widen what an un-entitled viewer can export relative to
 * what ResultTable already allowed. GeoJSON renders only when the host advertises
 * it in `exportFormats` (capabilities.export.formats); CSV is always offered
 * (the baseline tabular export), matching ResultTable's prior behaviour exactly.
 */
export function ResultExportButtons({
  response,
  omitCsvKeys,
  features,
  exportFormats = [],
  className,
}: {
  readonly response: QueryResponse;
  readonly omitCsvKeys?: readonly string[] | undefined;
  readonly features?: FeatureCollection | undefined;
  readonly exportFormats?: readonly string[] | undefined;
  readonly className?: string | undefined;
}) {
  return (
    <span className={className}>
      <button
        type="button"
        onClick={() => {
          downloadBlob(
            new Blob([csvFromResponse(response, omitCsvKeys)], {
              type: "text/csv;charset=utf-8",
            }),
            "theodolite-table.csv",
          );
        }}
      >
        Download CSV
      </button>
      {exportFormats.includes("geojson") ? (
        <button
          type="button"
          onClick={() => {
            downloadBlob(
              new Blob(
                [
                  JSON.stringify(
                    featureCollectionFromResponse(
                      response,
                      features,
                      omitCsvKeys,
                    ),
                  ),
                ],
                { type: "application/geo+json;charset=utf-8" },
              ),
              "theodolite-table.geojson",
            );
          }}
        >
          Download GeoJSON
        </button>
      ) : null}
    </span>
  );
}
