/* SPDX-License-Identifier: Apache-2.0 */
import { useEffect, useRef } from "react";
import { facetByMeasure } from "@theodolite/charts";
import type { QueryResponse } from "@theodolite/core";
import * as echarts from "echarts";

/**
 * Small-multiples facet grid: one compact chart per measure (see
 * `facetByMeasure`). Manages its own child DOM + echarts instances inside a
 * single ref'd grid container (the facet count is data-driven, so React does not
 * own the per-cell nodes), rebuilding on response/selection change.
 *
 * `selectedGeoid` dims the non-selected bar across every facet. No click→select
 * and no single PNG — a facet grid is a glanceable overview, not a single chart;
 * `onSelect` is accepted for PanelTile interface parity and intentionally unwired.
 */
export function ResultFacetGrid({
  response,
  selectedGeoid,
}: {
  readonly response: QueryResponse;
  readonly selectedGeoid?: string | undefined;
  readonly onSelect?: (geoid: string | undefined) => void;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) {
      return;
    }
    const facets = facetByMeasure(response, selectedGeoid);
    const charts = facets.map((facet) => {
      const cell = document.createElement("div");
      cell.className = "facet-cell";
      cell.style.height = "220px";
      host.appendChild(cell);
      const chart = echarts.init(cell);
      chart.setOption(facet.option, true);
      return chart;
    });
    const onResize = () => {
      for (const c of charts) c.resize();
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      for (const c of charts) c.dispose();
      host.innerHTML = "";
    };
  }, [response, selectedGeoid]);

  return (
    <div
      ref={hostRef}
      className="facet-grid"
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
        gap: 12,
      }}
    />
  );
}
