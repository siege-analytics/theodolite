/* SPDX-License-Identifier: Apache-2.0 */
import { describe, expect, it } from "vitest";
import type { TemporalWindowResponse } from "@theodolite/core";
import { timelineData, timelineOption } from "./timeline";

function baseResponse(
  overrides: Partial<TemporalWindowResponse>,
): TemporalWindowResponse {
  return {
    event: {
      event_uuid: "11111111-1111-1111-1111-111111111111",
      event_type: "narrative",
      event_date: "2026-01-15",
      narrative_event_type: "pledge_letter",
      duration_mode: "bounded",
      window_pre_days: 0,
      window_post_days: 180,
    },
    window: {
      start: "2026-01-15",
      end: "2026-07-14",
      pre_days: 0,
      post_days: 180,
      duration_mode: "bounded",
    },
    agents: [
      {
        agent_uuid: "a1",
        role_in_event: "signatory",
        resolved: true,
        kind: "candidate",
        fec_id: "H1",
      },
      { agent_uuid: "a2", role_in_event: "signatory", resolved: false },
    ],
    financial: {
      windowed: {
        available: false,
        reason: "held pending upstream data",
        grain: null,
      },
      cycle_context: {
        by_agent: { H1: { receipts_total: 500, spend_to_candidates: null } },
        note: "best-available",
      },
    },
    contract_version: "1",
    ...overrides,
  };
}

describe("timelineData", () => {
  it("drops unresolved agents, keeps resolved ones with cycle context", () => {
    const data = timelineData(baseResponse({}));
    expect(data).toEqual([
      {
        fecId: "H1",
        kind: "candidate",
        windowAmount: undefined,
        baselineAmount: undefined,
        delta: undefined,
        cycleReceipts: 500,
      },
    ]);
  });

  it("does not throw when a resolved agent has no by_agent entry (keyed-only-by-resolved shape)", () => {
    const response = baseResponse({
      agents: [
        {
          agent_uuid: "a3",
          role_in_event: "signatory",
          resolved: true,
          kind: "committee",
          fec_id: "C9",
        },
      ],
      financial: {
        windowed: { available: true, grain: "day", by_agent: {} },
        cycle_context: { by_agent: {}, note: "best-available" },
      },
    });
    expect(() => timelineData(response)).not.toThrow();
    expect(timelineData(response)).toEqual([
      {
        fecId: "C9",
        kind: "committee",
        windowAmount: undefined,
        baselineAmount: undefined,
        delta: undefined,
        cycleReceipts: undefined,
      },
    ]);
  });

  it("reads window/baseline/delta when available", () => {
    const response = baseResponse({
      financial: {
        windowed: {
          available: true,
          grain: "day",
          by_agent: {
            H1: {
              window_amount: 1000,
              baseline_amount: 400,
              delta: 600,
              baseline_span_days: 180,
            },
          },
        },
        cycle_context: {
          by_agent: { H1: { receipts_total: 500, spend_to_candidates: null } },
          note: "best-available",
        },
      },
    });
    expect(timelineData(response)[0]).toMatchObject({
      windowAmount: 1000,
      baselineAmount: 400,
      delta: 600,
    });
  });
});

describe("timelineOption", () => {
  it("renders the held (cycle-context-only) state when windowed is unavailable", () => {
    const option = timelineOption(baseResponse({})) as {
      title: { text: string; subtext?: string };
      series: Array<{ name: string; data: Array<{ value: number }> }>;
    };
    expect(option.title.text).toBe("Windowed delta not yet available");
    expect(option.title.subtext).toBe("held pending upstream data");
    expect(option.series).toHaveLength(1);
    expect(option.series[0]?.name).toBe("cycle receipts");
    expect(option.series[0]?.data[0]?.value).toBe(500);
  });

  it("renders baseline+window series when available", () => {
    const response = baseResponse({
      financial: {
        windowed: {
          available: true,
          grain: "day",
          by_agent: {
            H1: {
              window_amount: 1000,
              baseline_amount: 400,
              delta: 600,
              baseline_span_days: 180,
            },
          },
        },
        cycle_context: {
          by_agent: { H1: { receipts_total: 500, spend_to_candidates: null } },
          note: "best-available",
        },
      },
    });
    const option = timelineOption(response) as {
      series: Array<{ name: string; data: Array<{ value: number }> }>;
    };
    expect(option.series.map((s) => s.name)).toEqual(["baseline", "window"]);
    expect(option.series[0]?.data[0]?.value).toBe(400);
    expect(option.series[1]?.data[0]?.value).toBe(1000);
  });

  it("dims bars for a non-selected key", () => {
    const option = timelineOption(baseResponse({}), "someone-else") as {
      series: Array<{ data: Array<{ itemStyle: { opacity: number } }> }>;
    };
    expect(option.series[0]?.data[0]?.itemStyle.opacity).toBe(0.35);
  });
});
