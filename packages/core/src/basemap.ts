/* SPDX-License-Identifier: Apache-2.0 */
import type { BasemapId, FirstPartyBasemap } from "./specs";

/**
 * A tile URL is accepted as same-origin only when it is ROOT-RELATIVE: it
 * starts with a single `/` and not `//`. `//host/...` is protocol-relative
 * (resolves to an external origin) and a scheme like `https://` is plainly
 * external -- both are rejected. This is the load-bearing guard behind the
 * whole first-party-basemap option: without it, a `FirstPartyBasemap.url` of
 * `https://tile.external/...` would reintroduce exactly the external tile
 * dependency the option exists to eliminate.
 */
export function isSameOriginTileUrl(url: string): boolean {
  return url.startsWith("/") && !url.startsWith("//");
}

/** Type guard: a well-formed, same-origin {@link FirstPartyBasemap} object. */
export function isFirstPartyBasemap(
  value: unknown,
): value is FirstPartyBasemap {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  const attributionOk =
    record["attribution"] === undefined ||
    typeof record["attribution"] === "string";
  if (record["kind"] === "raster-xyz") {
    return (
      typeof record["url"] === "string" &&
      isSameOriginTileUrl(record["url"]) &&
      attributionOk
    );
  }
  if (record["kind"] === "vector-style") {
    return (
      typeof record["styleUrl"] === "string" &&
      isSameOriginTileUrl(record["styleUrl"]) &&
      attributionOk
    );
  }
  return false;
}

/**
 * Normalize untrusted JSON (from a spec or a `/capabilities` descriptor) into
 * a `BasemapId`, or `undefined` if it is not a valid basemap. Spec validators
 * call this instead of hardcoding the built-in string set, so the first-party
 * option is accepted everywhere a basemap is. A first-party object is
 * RECONSTRUCTED from its known fields (never passed through verbatim), so an
 * untrusted payload cannot smuggle extra keys into the validated spec, and the
 * same-origin guard in `isFirstPartyBasemap` is enforced on the way in.
 */
export function basemapFromUnknown(value: unknown): BasemapId | undefined {
  if (value === "osm" || value === "osm-hot" || value === "none") {
    return value;
  }
  if (isFirstPartyBasemap(value)) {
    if (value.kind === "vector-style") {
      return {
        kind: "vector-style",
        styleUrl: value.styleUrl,
        ...(value.attribution !== undefined
          ? { attribution: value.attribution }
          : {}),
      };
    }
    return {
      kind: "raster-xyz",
      url: value.url,
      ...(value.attribution !== undefined
        ? { attribution: value.attribution }
        : {}),
    };
  }
  return undefined;
}
