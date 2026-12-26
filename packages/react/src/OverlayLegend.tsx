/* SPDX-License-Identifier: Apache-2.0 */
import type { OverlayLegendRow } from "@theodolite/geo";

/**
 * The categorical legend + per-layer toggle control for `VectorOverlayMap`,
 * as a controlled, OpenLayers-free presentational component: one row per
 * layer, each a toggle button carrying a colour swatch, the layer label, and
 * -- for an empty or undrawable layer -- an honest note instead of being
 * silently dropped. A `"failed"` layer's toggle is disabled (there is nothing
 * to show or hide).
 *
 * Kept separate from the map so it renders (and is testable) in the node/jsdom
 * environment without instantiating OpenLayers, which that environment cannot
 * mount.
 */
export function OverlayLegend({
  rows,
  visibility,
  onToggle,
}: {
  readonly rows: readonly OverlayLegendRow[];
  readonly visibility: ReadonlyMap<string, boolean>;
  readonly onToggle: (id: string) => void;
}) {
  return (
    <ul className="overlay-legend">
      {rows.map((row) => {
        const visible = visibility.get(row.id) ?? true;
        return (
          <li key={row.id} className="overlay-legend-row">
            <button
              type="button"
              className="overlay-toggle"
              aria-pressed={visible}
              disabled={row.state === "failed"}
              onClick={() => onToggle(row.id)}
            >
              <i
                className="legend-swatch"
                aria-hidden="true"
                style={{ background: row.swatch, opacity: visible ? 1 : 0.3 }}
              />
              <span className="overlay-legend-label">{row.label}</span>
              {row.note !== undefined ? (
                <span className="overlay-legend-note"> — {row.note}</span>
              ) : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
