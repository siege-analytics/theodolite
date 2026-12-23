/* SPDX-License-Identifier: Apache-2.0 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { DataSourceClient } from "./client";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("DataSourceClient", () => {
  it("GETs registry JSON", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        expect(String(input)).toBe("http://mock.test/registry/");
        return new Response(
          JSON.stringify({
            vocabularyVersion: "civic-ontology/1.x",
            fields: [],
            dimensions: [],
          }),
          { status: 200 },
        );
      }),
    );
    const client = new DataSourceClient("http://mock.test/");
    const registry = await client.registry();
    expect(registry.vocabularyVersion).toBe("civic-ontology/1.x");
  });

  it("POSTs query JSON to a trailing-slash URL (regression: a bare /query 301s on Django and drops the POST body)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        expect(String(input)).toBe("http://mock.test/query/");
        expect(init?.method).toBe("POST");
        return new Response(
          JSON.stringify({ columns: [], rows: [], total: 0 }),
          { status: 200 },
        );
      }),
    );
    const client = new DataSourceClient("http://mock.test");
    const result = await client.query({
      select: [{ field: "contributions.amount", agg: "sum", as: "total" }],
      geography: { level: "county", vintage: "2024" },
      grain: ["geoid"],
      limit: 2,
    });
    expect(result.total).toBe(0);
  });

  it("sends a Bearer token when constructed with authToken", async () => {
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        expect(
          (init?.headers as Record<string, string> | undefined)?.authorization,
        ).toBe("Bearer secret");
        return new Response(
          JSON.stringify({
            vocabularyVersion: "civic-ontology/1.x",
            fields: [],
            dimensions: [],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      },
    );
    vi.stubGlobal("fetch", fetchMock);
    await new DataSourceClient("http://mock.test", {
      authToken: "secret",
    }).registry();
  });

  it("builds tile URLs without fetching", () => {
    const client = new DataSourceClient("http://mock.test");
    expect(client.tileUrl("county", "2024", 4, 3, 6)).toBe(
      "http://mock.test/tiles/county/2024/4/3/6.mvt",
    );
  });

  it("asks for JSON and does not use the HTTP cache", async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          vocabularyVersion: "civic-ontology/1.x",
          fields: [],
          dimensions: [],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchMock);
    const client = new DataSourceClient("http://mock.test");
    await client.registry();
    expect(fetchMock).toHaveBeenCalledWith(
      "http://mock.test/registry/",
      expect.objectContaining({
        cache: "no-store",
        headers: { accept: "application/json" },
      }),
    );
  });

  it("explains a non-JSON response instead of a parse SyntaxError", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        return new Response("<!doctype html>", {
          status: 502,
          headers: { "content-type": "text/html" },
        });
      }),
    );
    const client = new DataSourceClient("http://mock.test");
    await expect(client.registry()).rejects.toThrow(/not JSON|text\/html/);
  });

  it("GETs feature collections", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        expect(String(input)).toBe("http://mock.test/features/county/2024");
        return new Response(
          JSON.stringify({ type: "FeatureCollection", features: [] }),
          { status: 200 },
        );
      }),
    );
    const client = new DataSourceClient("http://mock.test");
    const body = await client.features("county", "2024");
    expect(body.type).toBe("FeatureCollection");
  });

  it("passes geometry kind on the features query string", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        expect(String(input)).toBe(
          "http://mock.test/features/county/2024?geometry=boundary",
        );
        return new Response(
          JSON.stringify({ type: "FeatureCollection", features: [] }),
          { status: 200 },
        );
      }),
    );
    const client = new DataSourceClient("http://mock.test");
    await client.features("county", "2024", "boundary");
  });
});

// A backend may return /capabilities either bare (the response IS the
// canonical Capabilities object, as the mock backend in
// mock-backend/src/fixtures.ts does) or enveloped (the canonical object is
// nested under `capabilities`, alongside backend-specific fields). This
// describe block pins both shapes.
describe("DataSourceClient capabilities() dual-shape handling", () => {
  const bareCapabilities = {
    entitlement: "public",
    suppression: { kThreshold: 10, buckets: "k10" },
    restrictedSurfacesExist: true,
    projections: {
      equalArea: "EPSG:5070",
      webMercator: "EPSG:3857",
      default: "EPSG:5070",
    },
    levels: ["county"],
    vintages: ["2024"],
    export: { formats: ["csv"], restrictedFieldsExportable: false },
  };

  it("returns the mock backend's bare top-level Capabilities unchanged (no wrapper to unwrap)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(bareCapabilities))),
    );
    const client = new DataSourceClient("http://mock.test");
    const capabilities = await client.capabilities();
    expect(capabilities).toEqual(bareCapabilities);
  });

  // Enveloped fixture: backend-specific top-level fields (including ones
  // whose names collide with canonical fields but have a different shape,
  // such as an object-valued `entitlement`) coexist with the nested
  // canonical `capabilities` object, which must win.
  it("unwraps an enveloped `capabilities` object instead of returning the wrapper", async () => {
    const envelopedShape = {
      contract_version: 1,
      features: { aggregate: { available: true } },
      suppression: { min_cell: 3 },
      entitlement: { tier: "anonymous" },
      tiles: { boundary_layers: {} },
      capabilities: bareCapabilities,
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(envelopedShape))),
    );
    const client = new DataSourceClient("http://data-source.example.org/api");
    const capabilities = await client.capabilities();
    expect(capabilities).toEqual(bareCapabilities);
  });

  it("throws when entitlement is not a recognized tier instead of silently passing it through", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ ...bareCapabilities, entitlement: "premium" }),
          ),
      ),
    );
    const client = new DataSourceClient("http://mock.test");
    await expect(client.capabilities()).rejects.toThrow(/entitlement/);
  });

  it("throws when a public response also marks restricted fields exportable (self-contradictory PII gate)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              ...bareCapabilities,
              export: { formats: ["csv"], restrictedFieldsExportable: true },
            }),
          ),
      ),
    );
    const client = new DataSourceClient("http://mock.test");
    await expect(client.capabilities()).rejects.toThrow(/self-contradictory/);
  });

  it("throws when suppression is missing instead of silently passing through malformed data", async () => {
    const { suppression: _suppression, ...withoutSuppression } =
      bareCapabilities;
    void _suppression;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(withoutSuppression))),
    );
    const client = new DataSourceClient("http://mock.test");
    await expect(client.capabilities()).rejects.toThrow(/suppression/);
  });

  // A bare non-object top-level JSON response (null, a string, an array) must not throw a
  // confusing native TypeError from indexing into it before validation runs.
  it("throws a clear adapter-boundary error when the response is not an object at all", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify(null), {
            headers: { "content-type": "application/json" },
          }),
      ),
    );
    const client = new DataSourceClient("http://mock.test");
    await expect(client.capabilities()).rejects.toThrow(
      /response is not an object/,
    );
  });
});

describe("DataSourceClient tileUrl() dual-shape handling", () => {
  it("falls through to the generic template when capabilities() was never called (unchanged mock-backend behavior)", () => {
    const client = new DataSourceClient("http://mock.test");
    expect(client.tileUrl("county", "2024", 4, 3, 6)).toBe(
      "http://mock.test/tiles/county/2024/4/3/6.mvt",
    );
  });

  it("falls through to the generic template when the resolved capabilities have no tiles.boundary_layers (mock-backend shape)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              entitlement: "public",
              suppression: { kThreshold: 10, buckets: "k10" },
              restrictedSurfacesExist: true,
              projections: {
                equalArea: "EPSG:5070",
                webMercator: "EPSG:3857",
                default: "EPSG:5070",
              },
              levels: ["county"],
              vintages: ["2024"],
              export: { formats: ["csv"], restrictedFieldsExportable: false },
            }),
          ),
      ),
    );
    const client = new DataSourceClient("http://mock.test");
    await client.capabilities();
    expect(client.tileUrl("county", "2024", 4, 3, 6)).toBe(
      "http://mock.test/tiles/county/2024/4/3/6.mvt",
    );
  });

  it("resolves the advertised per-layer template once capabilities() has resolved an enveloped response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              entitlement: "public",
              suppression: { kThreshold: 10, buckets: "k10" },
              restrictedSurfacesExist: true,
              projections: {
                equalArea: "EPSG:5070",
                webMercator: "EPSG:3857",
                default: "EPSG:5070",
              },
              levels: ["county"],
              vintages: ["2024"],
              export: { formats: ["csv"], restrictedFieldsExportable: false },
              capabilities: {
                entitlement: "public",
                suppression: { kThreshold: 10, buckets: "k10" },
                restrictedSurfacesExist: true,
                projections: {
                  equalArea: "EPSG:5070",
                  webMercator: "EPSG:3857",
                  default: "EPSG:5070",
                },
                levels: ["county"],
                vintages: ["2024"],
                export: { formats: ["csv"], restrictedFieldsExportable: false },
              },
              tiles: {
                boundary_layers: {
                  county: {
                    tile_url: "/api/geo/county/tiles/{z}/{x}/{y}.mvt",
                  },
                },
              },
            }),
          ),
      ),
    );
    const client = new DataSourceClient("http://data-source.example.org/api");
    await client.capabilities();
    expect(client.tileUrl("county", "2024", 4, 3, 6)).toBe(
      "http://data-source.example.org/api/geo/county/tiles/4/3/6.mvt",
    );
  });

  it("throws a clear error for an unknown boundary layer once an enveloped capabilities has resolved", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              entitlement: "public",
              suppression: { kThreshold: 10, buckets: "k10" },
              restrictedSurfacesExist: true,
              projections: {
                equalArea: "EPSG:5070",
                webMercator: "EPSG:3857",
                default: "EPSG:5070",
              },
              levels: ["county"],
              vintages: ["2024"],
              export: { formats: ["csv"], restrictedFieldsExportable: false },
              capabilities: {
                entitlement: "public",
                suppression: { kThreshold: 10, buckets: "k10" },
                restrictedSurfacesExist: true,
                projections: {
                  equalArea: "EPSG:5070",
                  webMercator: "EPSG:3857",
                  default: "EPSG:5070",
                },
                levels: ["county"],
                vintages: ["2024"],
                export: { formats: ["csv"], restrictedFieldsExportable: false },
              },
              tiles: { boundary_layers: {} },
            }),
          ),
      ),
    );
    const client = new DataSourceClient("http://data-source.example.org/api");
    await client.capabilities();
    expect(() => client.tileUrl("nonexistent", "2024", 1, 1, 1)).toThrow(
      /unknown boundary layer/,
    );
  });

  // Once a backend is known to publish a `tiles` capability at all, a
  // malformed/missing `boundary_layers` under it is a contract drift, not
  // "fall back to the generic template" -- that fallback would silently
  // build a URL this backend has said it does not serve.
  it("throws when tiles is present but boundary_layers is malformed instead of silently falling back to the generic template", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              entitlement: "public",
              suppression: { kThreshold: 10, buckets: "k10" },
              restrictedSurfacesExist: true,
              projections: {
                equalArea: "EPSG:5070",
                webMercator: "EPSG:3857",
                default: "EPSG:5070",
              },
              levels: ["county"],
              vintages: ["2024"],
              export: { formats: ["csv"], restrictedFieldsExportable: false },
              capabilities: {
                entitlement: "public",
                suppression: { kThreshold: 10, buckets: "k10" },
                restrictedSurfacesExist: true,
                projections: {
                  equalArea: "EPSG:5070",
                  webMercator: "EPSG:3857",
                  default: "EPSG:5070",
                },
                levels: ["county"],
                vintages: ["2024"],
                export: { formats: ["csv"], restrictedFieldsExportable: false },
              },
              tiles: {},
            }),
          ),
      ),
    );
    const client = new DataSourceClient("http://data-source.example.org/api");
    await client.capabilities();
    expect(() => client.tileUrl("county", "2024", 1, 1, 1)).toThrow(
      /boundary_layers is missing or malformed/,
    );
  });
});
