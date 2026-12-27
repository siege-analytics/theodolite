/* SPDX-License-Identifier: Apache-2.0 */
import { statusPanelModel } from "@theodolite/charts";
import type { QueryResponse } from "@theodolite/core";

function fmt(value: number | null): string {
  if (value === null) {
    return "—";
  }
  return Math.abs(value) >= 1000
    ? Math.round(value).toLocaleString()
    : `${Math.round(value * 100) / 100}`;
}

/**
 * A status/KPI panel: headline tiles (geoid count + min/max/mean/median of the
 * primary measure), plus a highlighted tile for the selected geoid when one is
 * picked. Non-echarts, plain-DOM (like ResultTopNPanel), so it renders + tests
 * in jsdom. `onSelect` is accepted for PanelTile interface parity; the tiles are
 * summary statistics, not per-geoid marks, so they are not click-to-select.
 */
export function ResultStatusPanel({
  response,
  selectedGeoid,
}: {
  readonly response: QueryResponse;
  readonly selectedGeoid?: string | undefined;
  readonly onSelect?: (geoid: string | undefined) => void;
}) {
  const model = statusPanelModel(response, selectedGeoid);
  return (
    <section className="status-panel">
      {model.measure ? (
        <p
          className="status-panel-measure"
          style={{ fontWeight: 600, margin: "0 0 8px" }}
        >
          {model.measure}
        </p>
      ) : null}
      <ul
        className="status-tiles"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(110px, 1fr))",
          gap: 10,
          margin: 0,
          padding: 0,
          listStyle: "none",
        }}
      >
        {model.tiles.map((t) => (
          <li
            key={t.label}
            className="status-tile"
            style={{
              border: "1px solid var(--line, #ccc)",
              borderRadius: 10,
              padding: "10px 12px",
            }}
          >
            <div
              className="status-tile-label"
              style={{ fontSize: 11, opacity: 0.7 }}
            >
              {t.label}
            </div>
            <div className="status-tile-value" style={{ fontSize: 20 }}>
              {fmt(t.value)}
            </div>
          </li>
        ))}
        {model.selected ? (
          <li
            className="status-tile status-tile-selected"
            style={{
              border: "2px solid var(--link, #1a2d7a)",
              borderRadius: 10,
              padding: "10px 12px",
            }}
          >
            <div
              className="status-tile-label"
              style={{ fontSize: 11, opacity: 0.7 }}
            >
              Selected · {model.selected.name}
            </div>
            <div className="status-tile-value" style={{ fontSize: 20 }}>
              {fmt(model.selected.value)}
            </div>
          </li>
        ) : null}
      </ul>
    </section>
  );
}
