/* SPDX-License-Identifier: Apache-2.0 */
import type { AgentPageSpec, QuerySpec } from "@theodolite/core";

/**
 * A static AgentPageSpec exercising the read-only Agent-page composition
 * against the in-repo mock backend. The facets
 * are SYNTHETIC same-geography rankings built from the mock registry's known
 * field aliases (contributions_amount, acs_median_household_income) -- real
 * per-entity relationship-edge binding (top donors/recipients/vendors/offices
 * for a specific candidate) is out of scope for this demo. The facets differ by
 * order/limit so "Showing top N of total" and the in-place "Table view ->"
 * drill-through are both visible.
 */
function rankedQuery(orderBy: string, limit: number): QuerySpec {
  return {
    select: [
      { field: "contributions.amount", agg: "sum", as: "contributions_amount" },
      {
        field: "acs.median_household_income",
        agg: "value",
        as: "acs_median_household_income",
      },
    ],
    geography: { level: "county", vintage: "2024" },
    grain: [],
    order: [{ field: orderBy, direction: "desc" }],
    limit,
  };
}

export function demoAgentPageSpec(): AgentPageSpec {
  return {
    id: "demo-agent-page",
    title: "Agent page (demo)",
    entity: {
      geoid: "48453",
      name: "Demo Candidate",
      kind: "candidate",
    },
    geography: { level: "county", vintage: "2024" },
    geometryKind: "seat-box",
    datasets: [
      {
        id: "map",
        title: "Contributions by county",
        query: rankedQuery("contributions_amount", 5),
      },
      {
        id: "top-contributions",
        title: "Top contributing counties",
        query: rankedQuery("contributions_amount", 3),
      },
      {
        id: "top-income",
        title: "Highest-income counties",
        query: rankedQuery("acs_median_household_income", 3),
      },
    ],
    map: { datasetId: "map", basemap: "osm" },
    facets: [
      {
        id: "contributions",
        title: "Top contributing counties",
        datasetId: "top-contributions",
      },
      {
        id: "income",
        title: "Highest-income counties",
        datasetId: "top-income",
      },
    ],
  };
}
