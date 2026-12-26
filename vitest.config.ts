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
  },
});
