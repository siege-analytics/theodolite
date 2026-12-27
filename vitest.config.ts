/* SPDX-License-Identifier: Apache-2.0 */
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@theodolite/core": fileURLToPath(
        new URL("./packages/core/src/index.ts", import.meta.url),
      ),
      "@theodolite/query": fileURLToPath(
        new URL("./packages/query/src/index.ts", import.meta.url),
      ),
      "@theodolite/geo": fileURLToPath(
        new URL("./packages/geo/src/index.ts", import.meta.url),
      ),
      "@theodolite/charts": fileURLToPath(
        new URL("./packages/charts/src/index.ts", import.meta.url),
      ),
    },
  },
  test: {
    include: [
      "packages/**/*.test.ts",
      "packages/**/*.test.tsx",
      "mock-backend/**/*.test.ts",
    ],
    environment: "node",
    // A10 (#40): MEASURE coverage, do not GATE it (yet). `pnpm test:coverage`
    // (and CI) prints a summary so the OL-render gap (A6) and others are visible;
    // no thresholds are set — shipping the measurement non-fatal first, per the
    // "measure before you gate" discipline. A threshold gate is a later step once
    // a baseline is established.
    coverage: {
      provider: "v8",
      reporter: ["text-summary", "json-summary"],
      include: ["packages/*/src/**"],
      // The OL-mounted render paths (VectorOverlayMap/ChoroplethMap) are only
      // exercised by the #45 Playwright e2e, which vitest cannot see — so their
      // low line-coverage here is EXPECTED, not a regression. That gap is A6/A11.
      reportOnFailure: true,
    },
  },
});
