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

createServer(async (req, res) => {
  try {
    const rel = normalize(
      decodeURIComponent(new URL(req.url, "http://localhost").pathname),
    ).replace(/^(\.\.[/\\])+/, "");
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
