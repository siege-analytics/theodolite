/* SPDX-License-Identifier: Apache-2.0 */
import type { TemporalWindowResponse } from "@theodolite/core";

/**
 * Per-agent datum derived from a `TemporalWindowResponse`, shaped for the
 * timeline panel's bar/annotation rendering.
 *
 * `windowAmount`/`baselineAmount`/`delta` are `undefined` whenever
 * `financial.windowed.available` is false (held by the backend)
 * OR the agent has no entry in `financial.windowed.by_agent` -- the response's
 * `by_agent` maps are keyed ONLY by resolved agents, so a
 * resolved-but-unlisted agent is a real,
 * expected shape, not a malformed one. `cycleReceipts` is the best-available
 * non-windowed substitute, always attempted regardless of `available`.
 */
export interface TimelineDatum {
  readonly fecId: string;
  readonly kind: "candidate" | "committee";
  readonly windowAmount: number | undefined;
  readonly baselineAmount: number | undefined;
  readonly delta: number | undefined;
  readonly cycleReceipts: number | undefined;
}

/**
 * Only resolved agents with a `fec_id` produce a datum -- an unresolved
 * agent (`resolved: false`, no `fec_id`) has nothing to key either
 * `by_agent` map by, and is dropped here rather than rendered as a
 * placeholder row (mirrors `barData`'s precedent of dropping rows it
 * cannot key, not fabricating a value for them).
 */
export function timelineData(
  response: TemporalWindowResponse,
): readonly TimelineDatum[] {
  const windowed = response.financial.windowed;
  const cycle = response.financial.cycle_context;
  const out: TimelineDatum[] = [];
  for (const agent of response.agents) {
    if (!agent.resolved || !agent.fec_id || !agent.kind) {
      continue;
    }
    const windowEntry = windowed.available
      ? windowed.by_agent?.[agent.fec_id]
      : undefined;
    const cycleEntry = cycle.by_agent[agent.fec_id];
    out.push({
      fecId: agent.fec_id,
      kind: agent.kind,
      windowAmount: windowEntry?.window_amount,
      baselineAmount: windowEntry?.baseline_amount,
      delta: windowEntry?.delta,
      cycleReceipts: cycleEntry?.receipts_total ?? undefined,
    });
  }
  return out;
}

/**
 * Builds an ECharts option for the timeline panel. Two render modes,
 * selected by `response.financial.windowed.available`:
 *
 * - **available**: a grouped bar per agent (baseline vs. window amount),
 *   so the event-study comparison the epic actually asks for is visible.
 * - **held** (the common case today, held by the backend): a
 *   single bar per agent of the best-available cycle-context total, with
 *   the window's `held` reason surfaced as a subtitle rather than left
 *   implicit -- a viewer should not have to infer from an empty chart
 *   that the windowed figure merely hasn't shipped yet.
 *
 * `selectedKey` follows this repo's established cross-filter convention
 * (reuse the existing `string | undefined` selection prop for any entity
 * key, not just a geoid) -- here it holds a `fec_id`, dimming the non-selected agent's
 * bars exactly like `barOption`/`lineOption` dim non-selected geoids.
 */
export function timelineOption(
  response: TemporalWindowResponse,
  selectedKey?: string,
): Record<string, unknown> {
  const data = timelineData(response);
  const available = response.financial.windowed.available;
  const opacityFor = (fecId: string) =>
    selectedKey && fecId !== selectedKey ? 0.35 : 1;

  if (available) {
    return {
      tooltip: { trigger: "axis" },
      grid: { left: 64, right: 16, top: 48, bottom: 32 },
      title: response.event
        ? { text: response.event.narrative_event_type, left: "center" }
        : undefined,
      xAxis: { type: "category", data: data.map((d) => d.fecId) },
      yAxis: { type: "value", name: "amount" },
      series: [
        {
          name: "baseline",
          type: "bar",
          data: data.map((d) => ({
            value: d.baselineAmount ?? 0,
            itemStyle: { opacity: opacityFor(d.fecId) },
          })),
        },
        {
          name: "window",
          type: "bar",
          data: data.map((d) => ({
            value: d.windowAmount ?? 0,
            itemStyle: { opacity: opacityFor(d.fecId) },
          })),
        },
      ],
    };
  }

  return {
    tooltip: { trigger: "axis" },
    grid: { left: 64, right: 16, top: 48, bottom: 32 },
    title: {
      text: "Windowed delta not yet available",
      subtext: response.financial.windowed.reason ?? undefined,
      left: "center",
    },
    xAxis: { type: "category", data: data.map((d) => d.fecId) },
    yAxis: { type: "value", name: "cycle receipts" },
    series: [
      {
        name: "cycle receipts",
        type: "bar",
        data: data.map((d) => ({
          value: d.cycleReceipts ?? 0,
          itemStyle: { opacity: opacityFor(d.fecId) },
        })),
      },
    ],
  };
}
