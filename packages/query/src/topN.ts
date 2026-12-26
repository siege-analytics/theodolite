/* SPDX-License-Identifier: Apache-2.0 */
import type { QueryResponse } from "@theodolite/core";

export interface TopNRow {
  readonly rank: number;
  readonly geoid: string | undefined;
  readonly name: string;
  readonly value: number | undefined;
  /**
   * Whether `value` comes from a `suppressionClass: "bucketed"` registry
   * field (the "soft-render" scope) --
   * true for every row when the response's measure column is bucketed, since
   * the measure is the same for the whole panel, not per-row. A soft-rendered
   * value is a k-anonymized estimate, not an exact figure; the renderer marks
   * it visually rather than letting it read as precise.
   */
  readonly isSoftRendered: boolean;
  /**
   * The backend attaches `coverage_caveat` directly to a result row when
   * that row's data is known-incomplete for its cycle -- carried through
   * here so a top-N panel can surface it, same signal `ResultTable`
   * surfaces per row. `undefined` when the backend did not send one for
   * this row.
   */
  readonly coverageCaveat: string | undefined;
}

// @theodolite/query stays geometry-agnostic (it has no dependency on
// @theodolite/geo, unlike @theodolite/charts), so this mirrors
// @theodolite/geo's firstMeasureKey locally rather than crossing that
// package boundary for one field-name lookup.
function firstMeasureKey(response: QueryResponse): string | undefined {
  return response.columns.find(
    (column) => column.key !== "geoid" && column.key !== "name",
  )?.key;
}

/**
 * Ranked rows for an aperture top-N facet panel: response.rows is already
 * ordered by the dataset's QuerySpec.order, so this only labels rank and
 * picks the display name/value -- it does not re-sort.
 *
 * `options.softRenderKeys` is the same
 * response-column-key set `@theodolite/query`'s `softRenderResponseKeys`
 * produces -- a panel has exactly one measure column (`firstMeasureKey`), so
 * whether that single column is bucketed is a per-panel fact applied to
 * every row, not a per-row lookup.
 */
export function topNRows(
  response: QueryResponse,
  options?: { readonly softRenderKeys?: readonly string[] | undefined },
): readonly TopNRow[] {
  const measure = firstMeasureKey(response);
  const isSoftRendered =
    measure !== undefined &&
    (options?.softRenderKeys?.includes(measure) ?? false);
  return response.rows.map((row, index) => {
    const geoid = row["geoid"];
    const name = row["name"];
    const value = measure ? row[measure] : undefined;
    const geoidText = typeof geoid === "string" ? geoid : undefined;
    const coverageCaveat = row["coverage_caveat"];
    return {
      rank: index + 1,
      geoid: geoidText,
      name: typeof name === "string" ? name : (geoidText ?? `#${index + 1}`),
      value: typeof value === "number" ? value : undefined,
      isSoftRendered,
      coverageCaveat:
        typeof coverageCaveat === "string" ? coverageCaveat : undefined,
    };
  });
}
