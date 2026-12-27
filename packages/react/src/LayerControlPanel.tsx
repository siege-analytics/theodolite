/* SPDX-License-Identifier: Apache-2.0 */
import type { BasemapOption, CatchmentOption } from "@theodolite/core";
import type { OverlayLegendRow } from "@theodolite/geo";

import { OverlayLegend } from "./OverlayLegend";

/**
 * The unified layer-control PANEL for {@link VectorOverlayMap} (#59-F): groups
 * the base-layer switcher, the mutually-exclusive catchment switcher, and the
 * per-layer toggle legend into ONE titled panel beneath the map, instead of the
 * loose stacked controls they used to be. This is the "layer panel" shape the
 * store-page spec asked for (base/catchment toggles + layer toggles together).
 *
 * OpenLayers-free + fully controlled (every bit of state arrives as a prop and
 * every change is a callback), so — exactly like {@link OverlayLegend}, and for
 * the same reason — it renders and is testable in node/jsdom WITHOUT mounting
 * the OL map. Each switcher renders only when it has >= 2 options (a lone base
 * or catchment is not a choice); the legend always renders.
 */
export function LayerControlPanel({
  baseOptions,
  baseIdx,
  onBaseChange,
  catchOptions,
  catchIdx,
  onCatchChange,
  legend,
  visibility,
  onToggle,
}: {
  readonly baseOptions: readonly BasemapOption[];
  readonly baseIdx: number;
  readonly onBaseChange: (index: number) => void;
  readonly catchOptions: readonly CatchmentOption[];
  readonly catchIdx: number;
  readonly onCatchChange: (index: number) => void;
  readonly legend: readonly OverlayLegendRow[];
  readonly visibility: ReadonlyMap<string, boolean>;
  readonly onToggle: (id: string) => void;
}) {
  return (
    <div className="layer-control-panel">
      <div className="layer-control-panel-title">Layers</div>
      {baseOptions.length > 1 ? (
        <label
          className="basemap-switcher"
          style={{ display: "block", margin: "6px 0", fontSize: 13 }}
        >
          <span style={{ marginRight: 6 }}>Base map</span>
          <select
            value={Math.min(baseIdx, baseOptions.length - 1)}
            onChange={(event) => onBaseChange(Number(event.target.value))}
          >
            {baseOptions.map((option, index) => (
              <option key={option.label} value={index}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {catchOptions.length > 1 ? (
        <label
          className="catchment-switcher"
          style={{ display: "block", margin: "6px 0", fontSize: 13 }}
        >
          <span style={{ marginRight: 6 }}>Trade area</span>
          <select
            value={Math.min(catchIdx, catchOptions.length - 1)}
            onChange={(event) => onCatchChange(Number(event.target.value))}
          >
            {catchOptions.map((option, index) => (
              <option key={option.layerId} value={index}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <OverlayLegend
        rows={legend}
        visibility={visibility}
        onToggle={onToggle}
      />
    </div>
  );
}
