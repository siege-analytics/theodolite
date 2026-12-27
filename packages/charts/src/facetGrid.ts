/* SPDX-License-Identifier: Apache-2.0 */
import type { QueryResponse } from "@theodolite/core";
import { measureKeys } from "@theodolite/geo";

export interface Facet {
  /** The measure column this small-multiple panel charts. */
  readonly measure: string;
  /** A compact echarts bar option (geoid → this measure). */
  readonly option: Record<string, unknown>;
}

interface FacetRow {
  readonly geoid: string;
  readonly name: string;
  readonly value: number;
}

function rowsFor(response: QueryResponse, measure: string): FacetRow[] {
  const out: FacetRow[] = [];
  for (const row of response.rows) {
    const geoid = row["geoid"];
    const value = row[measure];
    if (typeof geoid === "string" && typeof value === "number") {
      const name = row["name"];
      out.push({
        geoid,
        name: typeof name === "string" ? name : geoid,
        value,
      });
    }
  }
  return out;
}

function facetBarOption(
  rows: readonly FacetRow[],
  measure: string,
  selectedGeoid?: string,
): Record<string, unknown> {
  return {
    title: { text: measure, left: "center", textStyle: { fontSize: 12 } },
    grid: { left: 40, right: 8, top: 28, bottom: 20 },
    tooltip: { trigger: "axis", confine: true },
    xAxis: { type: "category", show: false, data: rows.map((r) => r.name) },
    yAxis: { type: "value", scale: true },
    series: [
      {
        type: "bar",
        data: rows.map((r) => ({
          value: r.value,
          itemStyle: {
            opacity: selectedGeoid && r.geoid !== selectedGeoid ? 0.35 : 1,
          },
        })),
      },
    ],
  };
}

/**
 * A FACET GRID (small multiples): one compact chart per MEASURE in the response,
 * laid out in a grid so several measures are compared at a glance. The
 * Theodolite standardisation of a small-multiples view (SU↔Theodolite parity
 * #38, Tier-2).
 *
 * The facet axis is the MEASURE set, because that is the only categorical axis
 * the `/theodolite/v0` response currently carries — rows are geoid→value(s) with
 * no dimension columns (the adapter advertises `dimensions: []`). A
 * single-measure dataset (e.g. the #4208 MHI poc) degrades to one facet; a
 * multi-measure query yields one panel each. Faceting by a DIMENSION value is a
 * fast-follow that needs the adapter to expose dimensions first — the shape here
 * (a list of {measure, option}) extends to that without a consumer change.
 *
 * `selectedGeoid` dims the non-selected bar in every facet (shared highlight
 * convention), so a selection reads consistently across the small multiples.
 */
export function facetByMeasure(
  response: QueryResponse,
  selectedGeoid?: string,
): Facet[] {
  return measureKeys(response).map((measure) => ({
    measure,
    option: facetBarOption(rowsFor(response, measure), measure, selectedGeoid),
  }));
}
