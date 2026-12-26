/* SPDX-License-Identifier: Apache-2.0 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { QuerySpec } from "@theodolite/core";
import { COUNTIES, runQuery } from "./fixtures";
import { handleContractRequest } from "./handlers";

const ranked: QuerySpec = {
  select: [{ field: "contributions.amount", agg: "sum", as: "total" }],
  geography: { level: "county", vintage: "2024" },
  grain: ["geoid"],
  order: [{ field: "total", direction: "desc" }],
  limit: 2,
};

describe("runQuery ranked", () => {
  it("returns limit rows and the untruncated total", () => {
    const result = runQuery(ranked);
    expect(result.rows).toHaveLength(2);
    expect(result.total).toBe(COUNTIES.length);
    expect(result.rows[0]?.["name"]).toBe("Harris");
    expect(result.rows[1]?.["name"]).toBe("Travis");
  });

  it("applies where before counting total", () => {
    const result = runQuery({
      ...ranked,
      where: {
        combinator: "and",
        rules: [{ field: "name", operator: "=", value: "Travis" }],
      },
      limit: 10,
    });
    expect(result.rows).toHaveLength(1);
    expect(result.total).toBe(1);
    expect(result.rows[0]?.["name"]).toBe("Travis");
  });

  it("ignores unknown where fields", () => {
    const result = runQuery({
      ...ranked,
      where: {
        combinator: "and",
        rules: [{ field: "party", operator: "=", value: "DEM" }],
      },
      limit: 10,
    });
    expect(result.total).toBe(COUNTIES.length);
  });

  it("treats an empty filter value as no-op", () => {
    const result = runQuery({
      ...ranked,
      where: {
        combinator: "and",
        rules: [{ field: "name", operator: "=", value: "" }],
      },
    });
    expect(result.total).toBe(COUNTIES.length);
    expect(result.rows).toHaveLength(2);
  });
});

describe("POST /query", () => {
  it("returns ranked rows and total over HTTP", async () => {
    const response = await handleContractRequest(
      new Request("http://127.0.0.1/query", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(ranked),
      }),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      rows: Array<Record<string, unknown>>;
      total: number;
    };
    expect(body.rows).toHaveLength(2);
    expect(body.total).toBe(5);
  });
});

describe("GET /features", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns one polygon per county with a geoid", async () => {
    const response = await handleContractRequest(
      new Request("http://127.0.0.1/features/county/2024"),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      features: Array<{
        properties: { geoid: string };
        geometry: { type: string };
      }>;
    };
    expect(body.features).toHaveLength(COUNTIES.length);
    expect(body.features[0]?.properties.geoid).toBe("48029");
    expect(body.features[0]?.geometry.type).toBe("Polygon");
  });

  it("returns seat points when geometry=point", async () => {
    const response = await handleContractRequest(
      new Request("http://127.0.0.1/features/county/2024?geometry=point"),
    );
    const body = (await response.json()) as {
      features: Array<{ geometry: { type: string } }>;
    };
    expect(body.features[0]?.geometry.type).toBe("Point");
  });

  it("proxies TIGERweb for boundary geometry", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        expect(String(input)).toContain("tigerweb.geo.census.gov");
        return new Response(
          JSON.stringify({
            type: "FeatureCollection",
            features: [
              {
                type: "Feature",
                properties: { GEOID: "48201", BASENAME: "Harris" },
                geometry: {
                  type: "Polygon",
                  coordinates: [
                    [
                      [-96, 29],
                      [-95, 29],
                      [-95, 30],
                      [-96, 29],
                    ],
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/geo+json" } },
        );
      }),
    );
    const response = await handleContractRequest(
      new Request("http://127.0.0.1/features/county/2024?geometry=boundary"),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      features: Array<{ properties: { geoid: string; name: string } }>;
    };
    expect(body.features[0]?.properties.geoid).toBe("48201");
    expect(body.features[0]?.properties.name).toBe("Harris");
  });
});

describe("GET catalog endpoints", () => {
  it("serves registry and capabilities", async () => {
    const registry = await handleContractRequest(
      new Request("http://127.0.0.1/registry"),
    );
    const capabilities = await handleContractRequest(
      new Request("http://127.0.0.1/capabilities"),
    );
    expect(registry.status).toBe(200);
    expect(capabilities.status).toBe(200);
  });
});
