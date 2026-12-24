/* SPDX-License-Identifier: Apache-2.0 */
import { request as httpRequest } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin, type ProxyOptions } from "vite";

const MOCK_API_PREFIXES = [
  "/registry",
  "/capabilities",
  "/query",
  "/tiles",
  "/features",
] as const;

function isMockApiPath(url: string): boolean {
  const path = url.split("?")[0] ?? "";
  return MOCK_API_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
}

function proxyMockBeforeHtml(): Plugin {
  return {
    name: "theodolite-proxy-mock-before-html",
    configureServer(server) {
      server.middlewares.use(
        (req: IncomingMessage, res: ServerResponse, next: () => void) => {
          const url = req.url ?? "";
          if (!isMockApiPath(url)) {
            next();
            return;
          }
          const upstream = httpRequest(
            {
              hostname: "127.0.0.1",
              port: 8787,
              path: url,
              method: req.method,
              headers: { ...req.headers, host: "127.0.0.1:8787" },
            },
            (incoming) => {
              res.writeHead(incoming.statusCode ?? 502, incoming.headers);
              incoming.pipe(res);
            },
          );
          upstream.on("error", () => {
            if (!res.headersSent) {
              res.statusCode = 502;
              res.setHeader("content-type", "application/json");
              res.end(
                JSON.stringify({
                  error:
                    "mock backend not running on :8787. Start both apps with pnpm dev.",
                }),
              );
            }
          });
          req.pipe(upstream);
        },
      );
    },
  };
}

function mockBackendProxy(): ProxyOptions {
  return {
    target: "http://127.0.0.1:8787",
    configure(proxy) {
      proxy.on("error", (_err, _req, res) => {
        if (!("writeHead" in res)) {
          return;
        }
        const response = res as ServerResponse;
        if (response.headersSent) {
          return;
        }
        response.writeHead(502, { "content-type": "application/json" });
        response.end(
          JSON.stringify({
            error:
              "mock backend not running on :8787. Start both apps with pnpm dev.",
          }),
        );
      });
    },
  };
}

export default defineConfig({
  plugins: [proxyMockBeforeHtml(), react()],
  resolve: {
    alias: {
      "@theodolite/core": fileURLToPath(
        new URL("../../packages/core/src/index.ts", import.meta.url),
      ),
      "@theodolite/query": fileURLToPath(
        new URL("../../packages/query/src/index.ts", import.meta.url),
      ),
      "@theodolite/geo": fileURLToPath(
        new URL("../../packages/geo/src/index.ts", import.meta.url),
      ),
      "@theodolite/charts": fileURLToPath(
        new URL("../../packages/charts/src/index.ts", import.meta.url),
      ),
      // More specific than "@theodolite/react" and listed before it so the
      // subpath export resolves to its own module rather than index.ts +
      // "/maplibre" (which is how the engine stays out of the default bundle).
      "@theodolite/react/maplibre": fileURLToPath(
        new URL("../../packages/react/src/maplibre.ts", import.meta.url),
      ),
      "@theodolite/react": fileURLToPath(
        new URL("../../packages/react/src/index.ts", import.meta.url),
      ),
      "@theodolite/embed": fileURLToPath(
        new URL("../../packages/embed/src/index.ts", import.meta.url),
      ),
    },
  },
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL("./index.html", import.meta.url)),
        embed: fileURLToPath(new URL("./embed.html", import.meta.url)),
      },
    },
  },
  server: {
    host: true,
    port: 5173,
    proxy: {
      "/registry": mockBackendProxy(),
      "/capabilities": mockBackendProxy(),
      "/query": mockBackendProxy(),
      "/tiles": mockBackendProxy(),
      "/features": mockBackendProxy(),
    },
  },
});
