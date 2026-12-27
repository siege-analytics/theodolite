/* SPDX-License-Identifier: Apache-2.0 */
import { useState } from "react";
import type { FeatureCollection, QueryResponse } from "@theodolite/core";
import { topNRows } from "@theodolite/query";
import { ResultExportButtons } from "./ResultExportButtons";
import { ResultTable } from "./ResultTable";
import { SuppressionNotice } from "./SuppressionNotice";

/**
 * A compact ranked facet panel for an aperture (see docs/design/m22-topn-panel.md):
 * rank + name + value for the dataset's QuerySpec.limit rows, an "of total"
 * count, and a drill-through toggle that expands in place -- never a route
 * change. Rows stay clickable into the shared cross-filter selection, same
 * as ResultTable and the chart panels.
 *
 * `response` is already truncated to the dataset's QuerySpec.limit; this
 * component cannot see the remaining `response.total - rows.length` rows on
 * its own. When the host passes `onSeeAll`, the button calls it so the host
 * can re-query with a higher/no limit and swap in a fuller `response` (see
 * docs/design/m22-topn-panel.md "Out of scope" -- no host wires this yet).
 * Without `onSeeAll`, the toggle still expands into a ResultTable, but over
 * the SAME already-truncated rows -- so it is labeled "Table view", not
 * "See all", to avoid promising rows it cannot show.
 */
export function ResultTopNPanel({
  response,
  selectedGeoid,
  onSelect,
  onSeeAll,
  columnLabels,
  omitCsvKeys,
  features,
  exportFormats,
  softRenderKeys,
}: {
  readonly response: QueryResponse;
  readonly selectedGeoid?: string | undefined;
  readonly onSelect: (geoid: string | undefined) => void;
  readonly onSeeAll?: (() => void) | undefined;
  readonly columnLabels?: Readonly<Record<string, string>> | undefined;
  readonly omitCsvKeys?: readonly string[] | undefined;
  readonly features?: FeatureCollection | undefined;
  readonly exportFormats?: readonly string[] | undefined;
  /**
   * Response-column keys whose underlying registry field is
   * `suppressionClass === "bucketed"` --
   * `@theodolite/query`'s `softRenderResponseKeys`. The single rendered
   * measure gets a soft-render marker when its key is in this set.
   */
  readonly softRenderKeys?: readonly string[] | undefined;
}) {
  const [expanded, setExpanded] = useState(false);
  const rows = topNRows(response, { softRenderKeys });
  const moreRowsExist = response.total > rows.length;

  if (expanded) {
    return (
      <section className="topn-panel topn-panel-expanded">
        <p>
          <button type="button" onClick={() => setExpanded(false)}>
            Back to top {rows.length}
          </button>
        </p>
        <ResultTable
          response={response}
          selectedGeoid={selectedGeoid}
          onSelect={onSelect}
          columnLabels={columnLabels}
          omitCsvKeys={omitCsvKeys}
          features={features}
          exportFormats={exportFormats}
          softRenderKeys={softRenderKeys}
        />
      </section>
    );
  }

  return (
    <section className="topn-panel">
      <SuppressionNotice suppression={response.suppression} />
      <p>
        Showing top {rows.length} of {response.total}
        {moreRowsExist && onSeeAll ? (
          <button type="button" onClick={onSeeAll}>
            See all &rarr;
          </button>
        ) : null}
        {moreRowsExist && !onSeeAll ? (
          <button type="button" onClick={() => setExpanded(true)}>
            Table view &rarr;
          </button>
        ) : null}
        {/* #4a: the CSV/GeoJSON export lived only inside ResultTable (one
            "Table view" drill-down away on an AgentPage facet). Surface it here
            on the collapsed panel too, through the SAME ResultExportButtons
            (same omitCsvKeys gate), so it is reachable without expanding. */}
        <ResultExportButtons
          className="topn-export"
          response={response}
          omitCsvKeys={omitCsvKeys}
          features={features}
          exportFormats={exportFormats}
        />
      </p>
      <ol className="topn-list">
        {rows.map((row) => {
          const selected =
            row.geoid !== undefined && row.geoid === selectedGeoid;
          return (
            <li
              key={row.geoid ?? row.rank}
              className={selected ? "selected" : undefined}
              title={row.coverageCaveat}
              onClick={() => {
                if (row.geoid === undefined) {
                  return;
                }
                onSelect(row.geoid === selectedGeoid ? undefined : row.geoid);
              }}
            >
              <span className="topn-rank">{row.rank}</span>
              <span className="topn-name">{row.name}</span>
              <span className="topn-value">
                {formatTopNValue(row.value, row.isSoftRendered)}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/**
 * A `≈` prefix on a soft-rendered value marks it as a `suppressionClass:
 * "bucketed"` k-anonymized estimate rather than an exact figure
 * -- the visual treatment itself is an ordinary UI-copy decision, not a
 * server-specified contract.
 */
function formatTopNValue(
  value: number | undefined,
  isSoftRendered = false,
): string {
  if (value === undefined) {
    return "";
  }
  const formatted = Math.round(value).toLocaleString();
  return isSoftRendered ? `≈ ${formatted}` : formatted;
}
