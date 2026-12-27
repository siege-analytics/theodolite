/* SPDX-License-Identifier: Apache-2.0 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { EMBED_VERSION, THEODOLITE_EMBED_VERSION_MARKER } from "./version";

// A9 — the embed carries a semver version signal for vendors. These assertions
// pin the CONTRACT; the actual package.json -> built-bundle stamping is proven
// by the build (the define substitution) and spot-checked in CI.
describe("embed version signal (A9)", () => {
  const pkg = JSON.parse(
    readFileSync(
      fileURLToPath(new URL("../package.json", import.meta.url)),
      "utf8",
    ),
  ) as { version: string };

  it("package.json declares a real, non-placeholder semver", () => {
    // 0.0.0 was the pre-A9 placeholder across every package; the embed is the
    // one PUBLISHED artifact, so it must carry a meaningful version.
    expect(pkg.version).toMatch(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/);
    expect(pkg.version).not.toBe("0.0.0");
  });

  it("falls back to a -dev sentinel when the build-time define is absent", () => {
    // In tsc/vitest/source-import paths tsup's __THEODOLITE_EMBED_VERSION__
    // define is not applied, so the module must degrade to a sentinel rather
    // than throw on an undefined global. The build replaces it with pkg.version.
    expect(EMBED_VERSION).toBe("0.0.0-dev");
  });

  it("exposes a greppable marker a vendor can read without executing the bundle", () => {
    expect(THEODOLITE_EMBED_VERSION_MARKER).toBe(
      `THEODOLITE_EMBED_VERSION=${EMBED_VERSION}`,
    );
    expect(
      THEODOLITE_EMBED_VERSION_MARKER.startsWith("THEODOLITE_EMBED_VERSION="),
    ).toBe(true);
  });
});
