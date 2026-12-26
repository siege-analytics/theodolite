/* SPDX-License-Identifier: Apache-2.0 */
import { describe, expect, it } from "vitest";
import type { DashboardSpec, QuerySpec } from "./specs";

describe("QuerySpec ranked shape", () => {
  it("accepts grain, order, and limit", () => {
    const spec: QuerySpec = {
      select: [{ field: "contributions.amount", agg: "sum", as: "total" }],
      geography: { level: "county", vintage: "2024" },
      grain: ["geoid"],
      order: [{ field: "total", direction: "desc" }],
      limit: 10,
    };
    expect(spec.order?.[0]?.direction).toBe("desc");
    expect(spec.limit).toBe(10);
  });
});

describe("DashboardSpec", () => {
  it("binds panels to named datasets and carries filters", () => {
    const query: QuerySpec = {
      select: [{ field: "contributions.amount", agg: "sum", as: "total" }],
      geography: { level: "county", vintage: "2024" },
      grain: ["geoid"],
      order: [{ field: "total", direction: "desc" }],
      limit: 10,
    };
    const dashboard: DashboardSpec = {
      id: "m0",
      title: "Counties",
      datasets: [{ id: "primary", title: "Contributions", query }],
      panels: [
        {
          id: "table",
          title: "Top counties",
          kind: "table",
          datasetId: "primary",
        },
      ],
      filters: [
        {
          id: "place",
          field: "geoid",
          operator: "=",
          value: "48453",
        },
      ],
    };
    expect(dashboard.datasets[0]?.id).toBe("primary");
    expect(dashboard.panels[0]?.datasetId).toBe("primary");
    expect(dashboard.filters?.[0]?.field).toBe("geoid");
  });
});
