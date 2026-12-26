/* SPDX-License-Identifier: Apache-2.0 */
import type { GeometryKind, QuerySpec } from "@theodolite/core";
import {
  CAPABILITIES,
  COUNTIES,
  REGISTRY,
  countyFeatures,
  runQuery,
} from "./fixtures";
import { fetchTigerCountyBoundaries } from "./tiger";

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET,POST,OPTIONS",
  "access-control-allow-headers": "content-type, accept",
};

function parseGeometryKind(value: string | null): GeometryKind {
  if (value === "point" || value === "boundary" || value === "seat-box") {
    return value;
  }
  return "seat-box";
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

function isQuerySpec(value: unknown): value is QuerySpec {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    Array.isArray(record["select"]) && typeof record["geography"] === "object"
  );
}

export async function handleContractRequest(
  request: Request,
): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/$/, "") || "/";

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: JSON_HEADERS });
  }

  if (request.method === "GET" && path === "/registry") {
    return json(REGISTRY);
  }

  if (request.method === "GET" && path === "/capabilities") {
    return json(CAPABILITIES);
  }

  if (request.method === "POST" && path === "/query") {
    const payload: unknown = await request.json();
    if (!isQuerySpec(payload)) {
      return json({ error: "invalid QuerySpec" }, 400);
    }
    return json(runQuery(payload));
  }

  const featureParts = path.match(/^\/features\/([^/]+)\/([^/]+)$/);
  if (request.method === "GET" && featureParts) {
    const level = featureParts[1];
    if (level !== "county") {
      return json({ error: "unknown level" }, 404);
    }
    const geometry = parseGeometryKind(url.searchParams.get("geometry"));
    if (geometry === "boundary") {
      try {
        return json(
          await fetchTigerCountyBoundaries(
            COUNTIES.map((county) => county.geoid),
          ),
        );
      } catch (caught: unknown) {
        return json({ error: String(caught) }, 502);
      }
    }
    return json(countyFeatures(geometry));
  }

  if (request.method === "GET" && path.startsWith("/tiles/")) {
    return new Response(new Uint8Array(), {
      status: 200,
      headers: {
        "content-type": "application/vnd.mapbox-vector-tile",
        "access-control-allow-origin": "*",
      },
    });
  }

  return json({ error: "not found" }, 404);
}
