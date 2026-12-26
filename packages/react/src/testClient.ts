/* SPDX-License-Identifier: Apache-2.0 */
import type {
  Capabilities,
  DataSourceClientLike,
  FeatureCollection,
  QueryResponse,
  QuerySpec,
  Registry,
  TemporalWindowRef,
  TemporalWindowResponse,
} from "@theodolite/core";

/**
 * A promise whose resolution is controlled by the test, used to hold a mock
 * client's registry/capabilities pending until the test decides they resolve
 * -- the timing lever the client-swap race regression tests need.
 */
export interface Deferred<T> {
  readonly promise: Promise<T>;
  resolve(value: T): void;
  reject(reason: unknown): void;
}

export function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

export function makeCapabilities(
  entitlement: Capabilities["entitlement"],
): Capabilities {
  return {
    entitlement,
    suppression: { kThreshold: 10, buckets: "k>=10" },
    restrictedSurfacesExist: true,
    projections: {
      equalArea: "EPSG:5070",
      webMercator: "EPSG:3857",
      default: "EPSG:5070",
    },
    levels: ["county"],
    vintages: ["2024"],
    geometryKinds: ["seat-box"],
    export: {
      formats: ["csv"],
      restrictedFieldsExportable: entitlement !== "public",
    },
  };
}

export function makeRegistry(): Registry {
  return {
    vocabularyVersion: "civic-ontology/1.x",
    fields: [
      {
        id: "committee.total_receipts",
        label: "Total receipts",
        type: "money",
        aggregations: ["sum"],
        levels: ["county"],
        vintages: ["2024"],
        temporal: "cycle",
        suppressionClass: "public",
        provenance: "mock",
      },
      {
        id: "committee.donor_name",
        label: "Donor name",
        type: "category",
        aggregations: ["value"],
        levels: ["county"],
        vintages: ["2024"],
        temporal: "none",
        suppressionClass: "restricted",
        provenance: "mock",
      },
    ],
    dimensions: [],
  };
}

export interface MockClient {
  readonly client: DataSourceClientLike;
  /** Every spec passed to query(), in call order. */
  readonly queryCalls: QuerySpec[];
  /** Every ref passed to temporalWindow(), in call order -- the
   * timeline-facet analogue of queryCalls, needed by
   * tests that assert *whether/which* temporalWindow() request was issued
   * without rendering ResultTimelineChart (not viable in jsdom -- echarts'
   * canvas renderer crashes on dispose without a real 2D context). */
  readonly temporalWindowCalls: TemporalWindowRef[];
  /** Resolve the (deferred) registry + capabilities for this client. */
  markReady(): void;
}

/**
 * A DataSourceClientLike whose registry()/capabilities() either resolve
 * immediately or stay pending until markReady() is called. query() and
 * features() record their calls and return promises that never resolve, so a
 * test can assert *whether* a request was issued against this client without
 * triggering any downstream re-render or child component work.
 */
export function makeMockClient(options: {
  readonly entitlement: Capabilities["entitlement"];
  /** When true, registry()/capabilities() stay pending until markReady(). */
  readonly deferReady?: boolean;
  /** Override the default registry (e.g. to include acs.* fields). */
  readonly registry?: Registry;
  /**
   * When provided, query() resolves with this function's result instead of
   * hanging forever (the default -- see the doc comment above). Needed by
   * any test asserting on RENDERED response content (e.g. a requery result),
   * not just on whether/which query was issued. May return a promise (e.g.
   * a real `DataSourceClient.query()` over a stubbed fetch, so the client's
   * own response validation runs); a synchronous throw becomes a rejected
   * query, as it would from a real client.
   */
  readonly queryResponse?: (
    spec: QuerySpec,
  ) => QueryResponse | Promise<QueryResponse>;
  /**
   * When provided, temporalWindow() resolves with this function's result
   * instead of hanging forever (the default). Needed by any test asserting
   * on a timeline panel's RENDERED content. Same promise/throw handling as
   * `queryResponse`.
   */
  readonly temporalWindowResponse?: (
    ref: TemporalWindowRef,
  ) => TemporalWindowResponse | Promise<TemporalWindowResponse>;
}): MockClient {
  const registry = options.registry ?? makeRegistry();
  const capabilities = makeCapabilities(options.entitlement);
  const queryCalls: QuerySpec[] = [];
  const temporalWindowCalls: TemporalWindowRef[] = [];
  const regGate = deferred<Registry>();
  const capGate = deferred<Capabilities>();

  const client: DataSourceClientLike = {
    baseUrl: "mock://client",
    authToken: undefined,
    registry(): Promise<Registry> {
      return options.deferReady ? regGate.promise : Promise.resolve(registry);
    },
    capabilities(): Promise<Capabilities> {
      return options.deferReady
        ? capGate.promise
        : Promise.resolve(capabilities);
    },
    query(spec: QuerySpec): Promise<QueryResponse> {
      queryCalls.push(spec);
      const queryResponse = options.queryResponse;
      if (queryResponse) {
        // The executor runs synchronously, so a plain value resolves with the
        // same timing as Promise.resolve(); a throw becomes a rejection.
        return new Promise<QueryResponse>((resolve) =>
          resolve(queryResponse(spec)),
        );
      }
      return new Promise<QueryResponse>(() => {});
    },
    tileUrl(): string {
      return "mock://tile";
    },
    // A narrower (zero-param) signature is assignable to the interface's
    // features(level, vintage, geometry?) and avoids unused-param lint.
    features(): Promise<FeatureCollection> {
      return new Promise<FeatureCollection>(() => {});
    },
    temporalWindow(ref: TemporalWindowRef): Promise<TemporalWindowResponse> {
      temporalWindowCalls.push(ref);
      const temporalWindowResponse = options.temporalWindowResponse;
      if (temporalWindowResponse) {
        return new Promise<TemporalWindowResponse>((resolve) =>
          resolve(temporalWindowResponse(ref)),
        );
      }
      return new Promise<TemporalWindowResponse>(() => {});
    },
  };

  return {
    client,
    queryCalls,
    temporalWindowCalls,
    markReady(): void {
      regGate.resolve(registry);
      capGate.resolve(capabilities);
    },
  };
}
