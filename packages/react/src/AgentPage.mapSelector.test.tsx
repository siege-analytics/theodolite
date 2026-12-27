// @vitest-environment jsdom
/* SPDX-License-Identifier: Apache-2.0 */
import { afterEach, describe, expect, it } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import type { AgentPageSpec, QueryResponse, QuerySpec } from "@theodolite/core";
import { AgentPage } from "./AgentPage";
import { makeMockClient } from "./testClient";

afterEach(cleanup);

// Two curated datasets distinguished by their select alias, so the mock client
// can resolve one and reject the other -- the lever that makes "which dataset
// the map reads" observable in jsdom (where the OL choropleth never renders
// because features() hangs).
const spec: AgentPageSpec = {
  id: "agent-page-selector",
  title: "Rep. Talarico",
  entity: { geoid: "H2TX35123", name: "James Talarico", kind: "candidate" },
  geography: { level: "county", vintage: "2024" },
  geometryKind: "seat-box",
  datasets: [
    {
      id: "receipts",
      title: "Receipts",
      query: {
        select: [
          { field: "committee.total_receipts", agg: "sum", as: "receipts" },
        ],
        geography: { level: "county", vintage: "2024" },
        grain: [],
      },
    },
    {
      id: "donors",
      title: "Donors",
      query: {
        select: [
          { field: "committee.total_receipts", agg: "sum", as: "donors" },
        ],
        geography: { level: "county", vintage: "2024" },
        grain: [],
      },
    },
  ],
  // Static map (the required non-interactive fallback) defaults to receipts.
  map: { datasetId: "receipts", basemap: "osm" },
  mapSelector: {
    label: "Measure",
    defaultOptionId: "r",
    options: [
      {
        id: "r",
        label: "Receipts",
        map: { datasetId: "receipts", measureKey: "receipts" },
      },
      {
        id: "d",
        label: "Donors",
        map: { datasetId: "donors", measureKey: "donors" },
      },
    ],
  },
  facets: [],
};

function isDonorsQuery(query: QuerySpec): boolean {
  return query.select.some((column) => column.as === "donors");
}

function donorsResponse(): QueryResponse {
  return {
    columns: [
      { key: "geoid", type: "geoid", level: "county" },
      { key: "donors", type: "money", level: "county" },
    ],
    rows: [{ geoid: "48001", donors: 5 }],
    total: 1,
  };
}

async function flushMicrotasks(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 8; i++) {
      await Promise.resolve();
    }
  });
}

describe("AgentPage mapSelector (#81)", () => {
  it("renders the curated selector and switches WHICH dataset the map reads", async () => {
    // receipts dataset rejects, donors resolves -> the map region's text tells
    // us which dataset `activeMap` currently points at.
    const mock = makeMockClient({
      entitlement: "staff",
      queryResponse: (query: QuerySpec) => {
        if (isDonorsQuery(query)) {
          return donorsResponse();
        }
        throw new Error("receipts boom");
      },
    });

    let view!: ReturnType<typeof render>;
    await act(async () => {
      view = render(<AgentPage client={mock.client} spec={spec} />);
    });
    await flushMicrotasks();

    // The visitor-facing selector is present, defaulting to the "r" option.
    const select = screen.getByRole("combobox") as HTMLSelectElement;
    expect(select.value).toBe("r");
    expect(
      Array.from(select.options).map((option) => option.textContent),
    ).toEqual(["Receipts", "Donors"]);

    // Default option -> map reads the rejected "receipts" dataset.
    expect(screen.getByText("Could not load map data.")).toBeDefined();

    // Switch to the "Donors" option: the map now reads the resolved "donors"
    // dataset, so it leaves the error state (features still hang -> "Loading").
    await act(async () => {
      fireEvent.change(select, { target: { value: "d" } });
    });
    await flushMicrotasks();

    expect((screen.getByRole("combobox") as HTMLSelectElement).value).toBe("d");
    expect(screen.queryByText("Could not load map data.")).toBeNull();
    expect(screen.getByText("Loading map...")).toBeDefined();

    void view;
  });

  it("renders no selector when the page carries no mapSelector", async () => {
    const noSelector: AgentPageSpec = {
      id: spec.id,
      title: spec.title,
      entity: spec.entity,
      geography: spec.geography,
      geometryKind: "seat-box",
      datasets: spec.datasets,
      map: { datasetId: "receipts", basemap: "osm" },
      facets: [],
    };
    const mock = makeMockClient({ entitlement: "staff" });
    await act(async () => {
      render(<AgentPage client={mock.client} spec={noSelector} />);
    });
    await flushMicrotasks();
    expect(screen.queryByRole("combobox")).toBeNull();
  });
});
