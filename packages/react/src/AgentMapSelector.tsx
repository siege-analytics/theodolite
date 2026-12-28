/* SPDX-License-Identifier: Apache-2.0 */
import type { AgentMapSelectorSpec } from "@theodolite/core";

/**
 * Visitor-facing measure/dataset selector for {@link AgentPage}'s choropleth
 * stage (driven by {@link AgentMapSelectorSpec}). Presentational only: it
 * renders the author-curated option labels as a `<select>` and reports the
 * chosen option id back up, where `AgentPage` swaps the active `AgentMapSpec`
 * and re-renders the choropleth against already-fetched, already-gated data.
 *
 * It deliberately mirrors `DashboardFilterBar`'s `<label><select>` chrome so a
 * host page gets a familiar, bounded control WITHOUT exposing the
 * `QueryWorkbench` analyst editor -- the visitor chooses WHICH curated measure/
 * dataset is shown, nothing more.
 */
export function AgentMapSelector({
  selector,
  selectedOptionId,
  onSelect,
}: {
  readonly selector: AgentMapSelectorSpec;
  readonly selectedOptionId: string;
  readonly onSelect: (optionId: string) => void;
}) {
  return (
    <div className="agent-page-map-selector controls">
      <label>
        {selector.label ?? "View"}
        <select
          className="agent-page-map-selector-select"
          value={selectedOptionId}
          onChange={(event) => onSelect(event.target.value)}
        >
          {selector.options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
