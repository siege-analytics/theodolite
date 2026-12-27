/* SPDX-License-Identifier: Apache-2.0 */
import { BIVARIATE_CLASS_COUNT, BIVARIATE_PALETTE } from "@theodolite/geo";

/**
 * The 2D legend for the bivariate choropleth (#38 Tier-3): a 3×3 grid of the
 * palette cells with the two measures as axes — measure1 low→high left→right,
 * measure2 low→high bottom→top (so the dark high/high corner sits top-right).
 * Pure/presentational (no OL), like OverlayLegend/LayerControlPanel.
 */
export function BivariateLegend({
  measure1,
  measure2,
}: {
  readonly measure1: string;
  readonly measure2: string;
}) {
  const n = BIVARIATE_CLASS_COUNT;
  // Rows top→bottom = measure2 high→low, so iterate j from n-1 down to 0.
  const rows = Array.from({ length: n }, (_, r) => n - 1 - r);
  const cols = Array.from({ length: n }, (_, c) => c);
  return (
    <div
      className="bivariate-legend"
      style={{ display: "flex", alignItems: "flex-end", gap: 6, fontSize: 11 }}
    >
      <span
        className="bivariate-legend-y"
        style={{
          writingMode: "vertical-rl",
          transform: "rotate(180deg)",
          color: "#555",
        }}
      >
        {measure2} →
      </span>
      <div>
        <div
          className="bivariate-legend-grid"
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${n}, 16px)`,
            gridTemplateRows: `repeat(${n}, 16px)`,
            gap: 1,
          }}
        >
          {rows.map((j) =>
            cols.map((i) => (
              <i
                key={`${i}-${j}`}
                aria-hidden="true"
                data-cell={`${i},${j}`}
                style={{
                  background: BIVARIATE_PALETTE[j]![i],
                  display: "block",
                }}
              />
            )),
          )}
        </div>
        <span className="bivariate-legend-x" style={{ color: "#555" }}>
          {measure1} →
        </span>
      </div>
    </div>
  );
}
