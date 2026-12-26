/* SPDX-License-Identifier: Apache-2.0 */
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import type {
  FeatureCollection,
  QueryCell,
  QueryResponse,
} from "@theodolite/core";
import {
  csvFromResponse,
  featureCollectionFromResponse,
} from "@theodolite/query";
import { SuppressionNotice } from "./SuppressionNotice";

const helper = createColumnHelper<Record<string, QueryCell>>();

export function ResultTable({
  response,
  selectedGeoid,
  onSelect,
  columnLabels,
  omitCsvKeys,
  features,
  exportFormats = [],
  softRenderKeys,
}: {
  readonly response: QueryResponse;
  readonly selectedGeoid?: string | undefined;
  readonly onSelect?: (geoid: string | undefined) => void;
  readonly columnLabels?: Readonly<Record<string, string>> | undefined;
  readonly omitCsvKeys?: readonly string[] | undefined;
  readonly features?: FeatureCollection | undefined;
  readonly exportFormats?: readonly string[] | undefined;
  /**
   * Response-column keys whose underlying registry field is
   * `suppressionClass === "bucketed"` --
   * `@theodolite/query`'s `softRenderResponseKeys`. A matching column's
   * cells render with a `≈` prefix and a tooltip marking them as
   * k-anonymized estimates rather than exact figures. Export is
   * unaffected -- bucketed fields are already exportable today via the
   * existing export gate; this only changes on-screen rendering.
   */
  readonly softRenderKeys?: readonly string[] | undefined;
}) {
  const softRenderSet = new Set(softRenderKeys ?? []);
  const columns = response.columns.map((column) => {
    const isSoftRendered = softRenderSet.has(column.key);
    return helper.accessor(column.key, {
      header: columnLabels?.[column.key] ?? column.key,
      cell: (info) => {
        const raw = info.getValue();
        const text = String(raw ?? "");
        if (!isSoftRendered || raw === null || raw === undefined) {
          return text;
        }
        return (
          <span title="Bucketed estimate, not an exact figure">≈ {text}</span>
        );
      },
    });
  });
  const table = useReactTable({
    data: [...response.rows],
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <section>
      <SuppressionNotice suppression={response.suppression} />
      <p>
        Showing {response.rows.length} of {response.total}{" "}
        <button
          type="button"
          onClick={() => {
            const blob = new Blob([csvFromResponse(response, omitCsvKeys)], {
              type: "text/csv;charset=utf-8",
            });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = "theodolite-table.csv";
            link.click();
            URL.revokeObjectURL(url);
          }}
        >
          Download CSV
        </button>
        {exportFormats.includes("geojson") ? (
          <button
            type="button"
            onClick={() => {
              const blob = new Blob(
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
              );
              const url = URL.createObjectURL(blob);
              const link = document.createElement("a");
              link.href = url;
              link.download = "theodolite-table.geojson";
              link.click();
              URL.revokeObjectURL(url);
            }}
          >
            Download GeoJSON
          </button>
        ) : null}
      </p>
      <table>
        <thead>
          {table.getHeaderGroups().map((group) => (
            <tr key={group.id}>
              {group.headers.map((header) => (
                <th key={header.id}>
                  {header.isPlaceholder
                    ? null
                    : flexRender(
                        header.column.columnDef.header,
                        header.getContext(),
                      )}
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.map((row) => {
            const geoid = row.original["geoid"];
            const geoidText = typeof geoid === "string" ? geoid : undefined;
            const selected =
              geoidText !== undefined && geoidText === selectedGeoid;
            // The backend attaches coverage_caveat directly to a result row
            // when that row's data is known-incomplete for its cycle --
            // surfaced as a tooltip rather than a new visible column,
            // matching the row object's own shape (never listed in
            // response.columns).
            const coverageCaveat = row.original["coverage_caveat"];
            const caveatTitle =
              typeof coverageCaveat === "string" ? coverageCaveat : undefined;
            return (
              <tr
                key={row.id}
                className={selected ? "selected" : undefined}
                title={caveatTitle}
                onClick={() => {
                  if (!onSelect) {
                    return;
                  }
                  onSelect(geoidText === selectedGeoid ? undefined : geoidText);
                }}
              >
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
