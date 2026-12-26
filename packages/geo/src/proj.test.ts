/* SPDX-License-Identifier: Apache-2.0 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { get as getProjection } from "ol/proj";
import { ensureEqualArea } from "./proj";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ensureEqualArea", () => {
  it("registers EPSG:5070 (CONUS Albers) and returns it unchanged — it resolves in ol/proj", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(ensureEqualArea("EPSG:5070")).toBe("EPSG:5070");
    expect(getProjection("EPSG:5070")).toBeTruthy();
    expect(warn).not.toHaveBeenCalled();
  });

  it("returns a built-in projection (EPSG:4326) unchanged without warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(ensureEqualArea("EPSG:4326")).toBe("EPSG:4326");
    expect(warn).not.toHaveBeenCalled();
  });

  it("fails LOUD on an unknown code: warns and returns the Web Mercator fallback instead of silently distorting area", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const result = ensureEqualArea("EPSG:99999");
    // The returned code is guaranteed to resolve (centralized fallback), so the
    // caller never silently falls back to Mercator on its own.
    expect(result).toBe("EPSG:3857");
    expect(getProjection(result)).toBeTruthy();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toMatch(/EPSG:99999.*not registered/s);
    expect(warn.mock.calls[0]?.[0]).toMatch(/equal-area/);
  });

  it("warns only once per unknown code (no per-render log spam)", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    // EPSG:99999 was already warned in the previous test (module-level dedupe).
    ensureEqualArea("EPSG:99999");
    ensureEqualArea("EPSG:99999");
    expect(warn).not.toHaveBeenCalled();
    // A different unknown code still warns (once).
    ensureEqualArea("EPSG:88888");
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
