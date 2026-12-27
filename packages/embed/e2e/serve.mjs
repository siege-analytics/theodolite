/* SPDX-License-Identifier: Apache-2.0 */
// Minimal, dependency-free static file server for the map-render e2e gate.
// Serves the @theodolite/embed package root so /demo/map-sizing.html can load
// the built /dist/theodolite-embed.js over http (same-origin, so the harness's
// canvas getImageData() is not tainted and drawnPixels can be measured).
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url)); // packages/embed
const PORT = Number(process.env.PORT || 5178);
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
};

// ── mock data-source backend (#4275 co-render case) ─────────────────────────
// A tiny, contract-valid /mockapi/* backend so the harness can drive a REAL
// <theodolite-dashboard> AgentPage carrying BOTH a choropleth map AND vector
// layers — the storeminder market-map composite — with no real backend. The
// shapes mirror the proven storeminder /theodolite/v0 adapter (pass the
// reference DataSourceClient validators). County-level, public ACS-MHI, 3
// counties whose geoids match the boundary features so the choropleth colours.
const MOCK = {
  registry: {
    vocabularyVersion: "civic-ontology/1.x",
    fields: [
      {
        id: "acs.median_household_income",
        label: "Median household income",
        type: "money",
        aggregations: ["value"],
        levels: ["county"],
        vintages: ["2024"],
        temporal: "vintage",
        suppressionClass: "public",
        provenance: "mock",
      },
    ],
    dimensions: [],
  },
  capabilities: {
    entitlement: "public",
    suppression: { kThreshold: 10, buckets: "geometric" },
    restrictedSurfacesExist: false,
    projections: {
      equalArea: "EPSG:5070",
      webMercator: "EPSG:3857",
      default: "EPSG:5070",
    },
    levels: ["county"],
    vintages: ["2024"],
    geometryKinds: ["boundary"],
    export: { formats: ["csv", "geojson"], restrictedFieldsExportable: false },
  },
  query: {
    columns: [
      { key: "geoid", type: "geoid", level: "county" },
      { key: "name", type: "string" },
      { key: "mhi", type: "money", suppressed: false },
    ],
    rows: [
      { geoid: "48453", name: "Travis", mhi: 90000 },
      { geoid: "48491", name: "Williamson", mhi: 110000 },
      { geoid: "48021", name: "Bastrop", mhi: 70000 },
    ],
    total: 3,
    suppression: { applied: false, rule: "k>=10", affectedRows: 0 },
  },
  features: {
    type: "FeatureCollection",
    features: [
      box("48453", "Travis", -97.95, 30.1, -97.6, 30.45),
      box("48491", "Williamson", -97.95, 30.45, -97.6, 30.8),
      box("48021", "Bastrop", -97.6, 30.0, -97.2, 30.35),
    ],
  },
};
function box(geoid, name, minx, miny, maxx, maxy) {
  return {
    type: "Feature",
    id: geoid,
    properties: { geoid, name },
    geometry: {
      type: "Polygon",
      coordinates: [
        [
          [minx, miny],
          [maxx, miny],
          [maxx, maxy],
          [minx, maxy],
          [minx, miny],
        ],
      ],
    },
  };
}
function mockResponse(pathname) {
  // Paths the DataSourceClient emits: /registry/, /capabilities/, /query/,
  // /features/<level>/<vintage>. Trailing slashes tolerated.
  const p = pathname.replace(/^\/mockapi/, "").replace(/\/$/, "");
  if (p === "/registry") return MOCK.registry;
  if (p === "/capabilities") return MOCK.capabilities;
  if (p === "/query") return MOCK.query;
  if (p.startsWith("/features")) return MOCK.features;
  return undefined;
}

createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(
      new URL(req.url, "http://localhost").pathname,
    );
    if (pathname.startsWith("/mockapi")) {
      const payload = mockResponse(pathname);
      if (payload === undefined) {
        res.writeHead(404);
        res.end("not found");
        return;
      }
      res.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        "access-control-allow-origin": "*",
      });
      res.end(JSON.stringify(payload));
      return;
    }
    const rel = normalize(pathname).replace(/^(\.\.[/\\])+/, "");
    const body = await readFile(join(ROOT, rel));
    res.writeHead(200, {
      "content-type": TYPES[extname(rel)] || "application/octet-stream",
    });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end("not found");
  }
}).listen(PORT, () => console.log(`e2e static server: ${ROOT} on :${PORT}`));
