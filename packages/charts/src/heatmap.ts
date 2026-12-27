/* SPDX-License-Identifier: Apache-2.0 */
import type { QueryResponse } from "@theodolite/core";
import { measureKeys } from "@theodolite/geo";

/**
 * A category × measure HEATMAP matrix: one coloured cell per
 * (row, measure) pair, the value mapped onto a sequential colour scale. The
 * Theodolite standardisation of SU's category×wave heatmap (SU↔Theodolite
 * parity #38, Tier-3).
 *
 * The two categorical axes are the only ones the `/theodolite/v0` response
 * carries (same constraint `facetGrid` documents): the ROW set (geoid→name) and
 * the MEASURE set. So the matrix is rows (y) × measures (x), coloured by value —
 * a single-measure dataset degrades honestly to a one-column heatmap, a
 * multi-measure query fills the grid. Faceting/heating by a DIMENSION value is a
 * fast-follow that needs the adapter to expose dimensions (today `dimensions:
 * []`); this shape extends to it without a consumer change.
 */
export interface HeatmapCell {
  /** Column index (measure) in {@link HeatmapModel.xCats}. */
  readonly x: number;
  /** Row index (category) in {@link HeatmapModel.yCats}. */
  readonly y: number;
  /** The numeric value coloured in this cell. */
  readonly value: number;
  /** The row's geoid — used for the shared selection-highlight convention. */
  readonly geoid: string;
}

export interface HeatmapModel {
  /** Column categories = the measure keys (x axis). */
  readonly xCats: readonly string[];
  /** Row categories = the row display names (y axis). */
  readonly yCats: readonly string[];
  /** One cell per (row, measure) pair that has a numeric value. */
  readonly cells: readonly HeatmapCell[];
  /** Min / max over the cell values — the visualMap domain (0/0 when empty). */
  readonly min: number;
  readonly max: number;
}

/**
 * Pure (row × measure) matrix model from a {@link QueryResponse}. A cell is
 * emitted only when its value is a finite number, so a missing/suppressed value
 * is an ABSENT cell (never a fabricated 0) — honest-empty, matching the rest of
 * the contract.
 */
export function heatmapModel(response: QueryResponse): HeatmapModel {
  const xCats = measureKeys(response);
  const yCats: string[] = [];
  const geoids: string[] = [];
  const cells: HeatmapCell[] = [];
  let min = Infinity;
  let max = -Infinity;

  for (const row of response.rows) {
    const geoid = row["geoid"];
    if (typeof geoid !== "string") {
      continue;
    }
    const name = row["name"];
    const y = yCats.length;
    yCats.push(typeof name === "string" ? name : geoid);
    geoids.push(geoid);
    xCats.forEach((measure, x) => {
      const value = row[measure];
      if (typeof value === "number" && Number.isFinite(value)) {
        cells.push({ x, y, value, geoid });
        if (value < min) min = value;
        if (value > max) max = value;
      }
    });
  }

  return {
    xCats,
    yCats,
    cells,
    min: cells.length ? min : 0,
    max: cells.length ? max : 0,
  };
}

/**
 * ECharts option for the category × measure heatmap. `selectedGeoid` dims every
 * cell whose row is not the selected one (the shared cross-panel highlight
 * convention used by bar/rose/facet).
 */
export function heatmapOption(
  response: QueryResponse,
  selectedGeoid?: string,
): Record<string, unknown> {
  const model = heatmapModel(response);
  return {
    tooltip: { position: "top" },
    grid: { left: 96, right: 16, top: 16, bottom: 56, containLabel: true },
    xAxis: { type: "category", data: model.xCats, splitArea: { show: true } },
    yAxis: { type: "category", data: model.yCats, splitArea: { show: true } },
    visualMap: {
      min: model.min,
      max: model.max,
      calculable: true,
      orient: "horizontal",
      left: "center",
      bottom: 8,
    },
    series: [
      {
        type: "heatmap",
        data: model.cells.map((cell) => ({
          value: [cell.x, cell.y, cell.value],
          itemStyle: {
            opacity: selectedGeoid && cell.geoid !== selectedGeoid ? 0.35 : 1,
          },
        })),
        label: { show: false },
      },
    ],
  };
}
