/* SPDX-License-Identifier: Apache-2.0 */
/**
 * The classed choropleth legend (quantile class swatches + a dedicated No-data
 * row, plus an optional secondary-overlay domain note). Extracted from
 * `ChoroplethMap` so `VectorOverlayMap`'s optional choropleth base layer (#4275)
 * renders the IDENTICAL legend — one implementation, no drift.
 */
import type { LegendClass } from "@theodolite/geo";
import { formatClassInterval } from "@theodolite/geo";
import {
  classColor,
  formatMeasure,
  NO_DATA_COLOR,
  type RampName,
} from "./choroplethPaint";

export function ChoroplethLegend({
  measureKey,
  classes,
  overlayDomain,
  overlayTitle,
  overlayKey,
  ramp,
}: {
  readonly measureKey: string | undefined;
  readonly classes: readonly LegendClass[];
  readonly overlayDomain?: readonly [number, number] | undefined;
  readonly overlayTitle?: string | undefined;
  readonly overlayKey?: string | undefined;
  /** The sequential ramp the swatches sample, matching the map fill. Default blues. */
  readonly ramp?: RampName | undefined;
}) {
  if (!(classes.length && measureKey)) {
    return (
      <p className="legend" style={{ marginTop: 8, fontSize: 12 }}>
        No numeric values to color
        {overlayDomain
          ? ` · Orange outline ${formatMeasure(overlayDomain[0])} – ${formatMeasure(overlayDomain[1])} (${overlayTitle ?? overlayKey})`
          : ""}
      </p>
    );
  }
  return (
    <div
      className="legend legend-classed"
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: "6px 14px",
        marginTop: 8,
        fontSize: 12,
        lineHeight: 1.4,
      }}
    >
      <span className="legend-measure" style={{ fontWeight: 600 }}>
        {measureKey}
      </span>
      <ul
        className="legend-classes"
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "4px 12px",
          margin: 0,
          padding: 0,
          listStyle: "none",
        }}
      >
        {classes.map((cls, index) => (
          <li
            key={`${cls.min}-${cls.max}-${index}`}
            className="legend-class"
            style={{ display: "flex", alignItems: "center", gap: 6 }}
          >
            <i
              className="legend-swatch"
              aria-hidden="true"
              style={{
                display: "inline-block",
                width: 14,
                height: 14,
                borderRadius: 3,
                background: classColor(index, classes.length, ramp),
              }}
            />
            <span className="legend-interval">
              {formatClassInterval(cls, formatMeasure)}
            </span>
          </li>
        ))}
        <li
          className="legend-class legend-nodata"
          style={{ display: "flex", alignItems: "center", gap: 6 }}
        >
          <i
            className="legend-swatch"
            aria-hidden="true"
            style={{
              display: "inline-block",
              width: 14,
              height: 14,
              borderRadius: 3,
              background: NO_DATA_COLOR,
            }}
          />
          <span className="legend-interval">No data</span>
        </li>
      </ul>
      {overlayDomain ? (
        <span className="legend-overlay">
          {`Orange outline ${formatMeasure(overlayDomain[0])} – ${formatMeasure(overlayDomain[1])} (${overlayTitle ?? overlayKey})`}
        </span>
      ) : null}
    </div>
  );
}
