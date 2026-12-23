/* SPDX-License-Identifier: Apache-2.0 */
import type {
  Capabilities,
  FeatureCollection,
  GeometryKind,
  QueryResponse,
  Registry,
  TemporalWindowRef,
  TemporalWindowResponse,
} from "./contract";
import { defaultPaths } from "./contract";
import type { QuerySpec } from "./specs";

/**
 * Structural shape of a DataSourceClient. Declared separately from the
 * concrete class so alternative backends (e.g. a host-supplied adapter that
 * translates a non-contract API) can satisfy the same
 * contract without being instances of this class -- DataSourceClient has
 * private members (headers, getJson), which makes the class itself
 * nominal for assignability purposes even though nothing about its
 * public surface requires that. Consumers that only need the public
 * surface (QueryWorkbench's client prop) should type against this
 * interface, not the class.
 */
export interface DataSourceClientLike {
  readonly baseUrl: string;
  readonly authToken: string | undefined;
  registry(): Promise<Registry>;
  capabilities(): Promise<Capabilities>;
  query(spec: QuerySpec): Promise<QueryResponse>;
  tileUrl(
    level: string,
    vintage: string,
    z: number,
    x: number,
    y: number,
  ): string;
  features(
    level: string,
    vintage: string,
    geometry?: GeometryKind,
  ): Promise<FeatureCollection>;
  temporalWindow(ref: TemporalWindowRef): Promise<TemporalWindowResponse>;
}

export class DataSourceClient implements DataSourceClientLike {
  readonly baseUrl: string;
  readonly authToken: string | undefined;
  // The raw, unwrapped /capabilities response, cached after the first
  // capabilities() call -- tileUrl() reads this synchronously to tell
  // whether this backend advertises its own tile templates.
  private rawCapabilitiesCache: Record<string, unknown> | undefined;

  constructor(
    baseUrl: string,
    options?: { readonly authToken?: string | undefined },
  ) {
    this.baseUrl = baseUrl.replace(/\/$/, "");
    this.authToken = options?.authToken;
  }

  /**
   * The origin (protocol+host, no path) `tileUrl()`'s advertised-template
   * branch resolves a boundary-layer template against -- advertised tile
   * URLs are origin-absolute, not `baseUrl`-relative. Computed lazily,
   * on first actual use, rather than eagerly in the constructor: `new
   * URL()` throws on a relative `baseUrl` with no `window` to supply a
   * base, and the mock-backend zero-config path never needs an origin at
   * all (its `tileUrl()` calls never reach this). Eager construction-time
   * parsing would make every `new DataSourceClient(...)` call capable of
   * throwing for a relative baseUrl outside a browser context, even for a
   * caller that never reaches `tileUrl()`'s advertised-template branch.
   */
  private resolveOrigin(): string {
    return new URL(
      this.baseUrl,
      typeof window !== "undefined" ? window.location.href : undefined,
    ).origin;
  }

  private headers(
    extra?: Readonly<Record<string, string>>,
  ): Record<string, string> {
    return {
      accept: "application/json",
      ...(this.authToken ? { authorization: `Bearer ${this.authToken}` } : {}),
      ...extra,
    };
  }

  async registry(): Promise<Registry> {
    return this.getJson<Registry>(defaultPaths.registry);
  }

  /**
   * Accepts two `/capabilities` response shapes (data-source contract §4):
   *
   * - bare: the response IS the canonical `Capabilities` object (the in-repo
   *   mock backend, `mock-backend/src/fixtures.ts`);
   * - enveloped: the canonical object is nested under a top-level
   *   `capabilities` key, alongside backend-specific fields such as an
   *   optional `tiles` descriptor (see `tileUrl()`).
   *
   * The nested `capabilities` object wins when present; otherwise the raw
   * response is treated as already canonical. Either way it is validated
   * before it is trusted, because entitlement and suppression gate what the
   * UI may show.
   */
  async capabilities(): Promise<Capabilities> {
    const raw = await this.getJson<unknown>(defaultPaths.capabilities);
    const capabilities = unwrapCapabilities(raw);
    // unwrapCapabilities already confirmed raw is a plain object (it throws
    // otherwise) -- cache it so tileUrl() can read tiles.boundary_layers.
    this.rawCapabilitiesCache = raw as Record<string, unknown>;
    return capabilities;
  }

  async query(spec: QuerySpec): Promise<QueryResponse> {
    const response = await fetch(`${this.baseUrl}${defaultPaths.query}`, {
      method: "POST",
      cache: "no-store",
      headers: this.headers({ "content-type": "application/json" }),
      body: JSON.stringify(spec),
    });
    return readJson<QueryResponse>(response, defaultPaths.query);
  }

  /**
   * A backend using the enveloped `/capabilities` shape may advertise its
   * own per-layer tile templates under `tiles.boundary_layers[level].tile_url`
   * -- a server-supplied, ORIGIN-absolute path with `{z}`/`{x}`/`{y}`
   * placeholders (not relative to `baseUrl`'s own mount point).
   *
   * If `capabilities()` has already resolved AND the cached raw payload has
   * a `tiles` descriptor, the advertised per-layer template is used.
   * Otherwise this falls through to the generic contract template
   * `/tiles/{level}/{vintage}/{z}/{x}/{y}.mvt` -- the mock-backend path (no
   * `tiles` key exists there at all) AND the "called before capabilities()
   * resolved" cold-start case. This class must keep working with zero
   * `capabilities()` calls for the zero-config path, so it cannot tell
   * "never advertises tiles" from "not resolved yet" before any response
   * has arrived.
   */
  tileUrl(
    level: string,
    vintage: string,
    z: number,
    x: number,
    y: number,
  ): string {
    const tiles = this.rawCapabilitiesCache?.["tiles"];
    if (isPlainObject(tiles)) {
      // Once we know this backend publishes a `tiles` capability at all, a
      // malformed/missing `boundary_layers` under it is a contract drift,
      // not "this must be a bare-shape backend" -- falling through to the
      // generic template here would request a route this backend has said
      // it does not use. Fail loud instead.
      const boundaryLayers = tiles["boundary_layers"];
      if (!isPlainObject(boundaryLayers)) {
        throw new Error(
          "DataSourceClient.tileUrl(): capabilities.tiles.boundary_layers is " +
            `missing or malformed -- got ${JSON.stringify(boundaryLayers)}.`,
        );
      }
      const layer = boundaryLayers[level];
      if (isPlainObject(layer) && typeof layer["tile_url"] === "string") {
        return this.substituteTileTemplate(layer["tile_url"], z, x, y);
      }
      throw new Error(
        `DataSourceClient.tileUrl(): unknown boundary layer "${level}"; ` +
          `available: ${Object.keys(boundaryLayers).join(", ") || "(none)"}`,
      );
    }
    return `${this.baseUrl}${defaultPaths.tiles}/${level}/${vintage}/${z}/${x}/${y}.mvt`;
  }

  private substituteTileTemplate(
    template: string,
    z: number,
    x: number,
    y: number,
  ): string {
    return `${this.resolveOrigin()}${template
      .replace("{z}", String(z))
      .replace("{x}", String(x))
      .replace("{y}", String(y))}`;
  }

  async features(
    level: string,
    vintage: string,
    geometry?: GeometryKind,
  ): Promise<FeatureCollection> {
    const query = geometry ? `?geometry=${encodeURIComponent(geometry)}` : "";
    return this.getJson<FeatureCollection>(
      `${defaultPaths.features}/${level}/${vintage}${query}`,
    );
  }

  async temporalWindow(
    ref: TemporalWindowRef,
  ): Promise<TemporalWindowResponse> {
    const params = new URLSearchParams();
    if ("event" in ref) {
      params.set("event", ref.event);
    } else {
      params.set("date", ref.date);
      if (ref.windowPreDays !== undefined) {
        params.set("window_pre_days", String(ref.windowPreDays));
      }
      if (ref.windowPostDays !== undefined) {
        params.set("window_post_days", String(ref.windowPostDays));
      }
      for (const agent of ref.agents) {
        params.append("agent", `${agent.kind}:${agent.fecId}`);
      }
    }
    if (ref.cycle !== undefined) {
      params.set("cycle", String(ref.cycle));
    }
    return this.getJson<TemporalWindowResponse>(
      `${defaultPaths.temporalWindow}?${params.toString()}`,
    );
  }

  private async getJson<T>(path: string): Promise<T> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      cache: "no-store",
      headers: this.headers(),
    });
    return readJson<T>(response, path);
  }
}

/**
 * `typeof x === "object"` is true for arrays too, so every "is this a plain
 * object" check needs an explicit `Array.isArray` exclusion alongside the
 * `null` exclusion.
 */
function isPlainObject(x: unknown): x is Record<string, unknown> {
  return typeof x === "object" && x !== null && !Array.isArray(x);
}

const KNOWN_ENTITLEMENT_TIERS: ReadonlySet<Capabilities["entitlement"]> =
  new Set(["public", "authenticated", "staff"]);

/**
 * Validates the fields a consumer of `Capabilities` actually reads before
 * trusting them. Rationale per field: `entitlement`/`suppression`/
 * `restrictedSurfacesExist` gate UI surfaces and row visibility;
 * `projections`/`levels`/`vintages`/`export` are structurally required by
 * the full `Capabilities` type.
 */
function assertValidCapabilities(
  value: unknown,
): asserts value is Capabilities {
  if (!isPlainObject(value)) {
    throw new Error(
      "DataSourceClient.capabilities(): response is not an object -- got " +
        `${JSON.stringify(value)}.`,
    );
  }
  if (
    !KNOWN_ENTITLEMENT_TIERS.has(
      value["entitlement"] as Capabilities["entitlement"],
    )
  ) {
    throw new Error(
      `DataSourceClient.capabilities(): entitlement ${JSON.stringify(value["entitlement"])} ` +
        'is not one of "public" | "authenticated" | "staff" -- entitlement is ' +
        "security/authorization-relevant and must not silently pass through an " +
        "unrecognized value.",
    );
  }
  const suppression = value["suppression"];
  if (
    !isPlainObject(suppression) ||
    typeof suppression["kThreshold"] !== "number" ||
    typeof suppression["buckets"] !== "string" ||
    suppression["buckets"].length === 0
  ) {
    throw new Error(
      "DataSourceClient.capabilities(): suppression is missing or malformed " +
        "(expected {kThreshold: number, buckets: non-empty string}) -- suppression " +
        "gates which rows the UI may render un-bucketed and must not silently pass " +
        "through malformed.",
    );
  }
  if (typeof value["restrictedSurfacesExist"] !== "boolean") {
    throw new Error(
      "DataSourceClient.capabilities(): restrictedSurfacesExist is missing or not " +
        "a boolean -- gates whether restricted-surface UI is shown at all and must " +
        "not silently pass through malformed.",
    );
  }
  const projections = value["projections"];
  if (
    !isPlainObject(projections) ||
    typeof projections["equalArea"] !== "string" ||
    typeof projections["webMercator"] !== "string" ||
    typeof projections["default"] !== "string"
  ) {
    throw new Error(
      "DataSourceClient.capabilities(): projections is missing or malformed " +
        "(expected {equalArea: string, webMercator: string, default: string}).",
    );
  }
  if (
    !Array.isArray(value["levels"]) ||
    !value["levels"].every((l) => typeof l === "string")
  ) {
    throw new Error(
      "DataSourceClient.capabilities(): levels is missing or not a string array.",
    );
  }
  if (
    !Array.isArray(value["vintages"]) ||
    !value["vintages"].every((v) => typeof v === "string")
  ) {
    throw new Error(
      "DataSourceClient.capabilities(): vintages is missing or not a string array.",
    );
  }
  const exportShape = value["export"];
  if (
    !isPlainObject(exportShape) ||
    !Array.isArray(exportShape["formats"]) ||
    !exportShape["formats"].every((f) => typeof f === "string") ||
    typeof exportShape["restrictedFieldsExportable"] !== "boolean"
  ) {
    throw new Error(
      "DataSourceClient.capabilities(): export is missing or malformed (expected " +
        "{formats: string[], restrictedFieldsExportable: boolean}) -- " +
        "restrictedFieldsExportable gates whether restricted fields may be exported.",
    );
  }
  // A "public" tier that also claims restricted fields are exportable is
  // self-contradictory -- it would let a public caller export restricted PII.
  if (
    value["entitlement"] === "public" &&
    exportShape["restrictedFieldsExportable"] === true
  ) {
    throw new Error(
      'DataSourceClient.capabilities(): self-contradictory -- entitlement "public" ' +
        "with export.restrictedFieldsExportable:true would let a public caller " +
        "export restricted fields. Refusing to trust a contradictory PII gate.",
    );
  }
}

/**
 * Unwraps an enveloped `/capabilities` response (canonical object nested
 * under `resp.capabilities`) or passes through a bare canonical response,
 * whichever shape `raw` turns out to be. See `capabilities()`'s doc comment.
 */
function unwrapCapabilities(raw: unknown): Capabilities {
  if (!isPlainObject(raw)) {
    throw new Error(
      "DataSourceClient.capabilities(): response is not an object -- got " +
        `${JSON.stringify(raw)}.`,
    );
  }
  const candidate = isPlainObject(raw["capabilities"])
    ? raw["capabilities"]
    : raw;
  assertValidCapabilities(candidate);
  return candidate;
}

async function readJson<T>(response: Response, path: string): Promise<T> {
  const text = await response.text();
  const type = response.headers.get("content-type") ?? "";
  const trimmed = text.trim();
  const looksLikeJson = trimmed.startsWith("{") || trimmed.startsWith("[");
  if (!type.includes("json") && !looksLikeJson) {
    throw new Error(
      `${path} returned ${response.status} (${type || "not JSON"}). Start both apps with pnpm dev (mock on :8787).`,
    );
  }
  let parsed: T;
  try {
    parsed = JSON.parse(text) as T;
  } catch {
    throw new Error(`${path} returned invalid JSON (${response.status})`);
  }
  if (!response.ok) {
    throw new Error(`${path} failed: ${response.status}`);
  }
  return parsed;
}
