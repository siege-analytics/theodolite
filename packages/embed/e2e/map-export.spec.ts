/* SPDX-License-Identifier: Apache-2.0 */
import { test, expect } from "@playwright/test";

// #82 — real-browser proof of the map-export path. jsdom cannot acquire a 2D
// canvas context, so this is the only place the PNG compositing runs for real.
// Loads demo/map-export.html (an untainted basemap:none overlay) and asserts
// the bundle's export helpers produce a real PNG data URL, merged GeoJSON, and
// a round-tripping share-link against the LIVE OpenLayers map.
test.describe("map export — PNG / GeoJSON / share-link on the live OL map (#82)", () => {
  test("exports a non-trivial PNG, merged GeoJSON and a round-tripping share-link", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.goto("/demo/map-export.html?src=../dist/theodolite-embed.js");
    await page.waitForFunction(
      () =>
        (window as unknown as { __exportReady?: boolean }).__exportReady ===
        true,
      undefined,
      { timeout: 30_000 },
    );
    await page.waitForTimeout(500);

    const probe = JSON.parse(
      await page.evaluate(() =>
        (window as unknown as { __exportProbe: () => string }).__exportProbe(),
      ),
    ) as {
      png: { prefix: string; length: number } | null;
      geojson: { features: number } | null;
      share: { ok: boolean } | null;
      error: string | null;
    };

    expect(errors, `no page errors: ${errors.join(" | ")}`).toEqual([]);
    expect(probe.error, `export probe error: ${probe.error}`).toBeNull();

    // PNG: a real base64 PNG data URL, not a 'data:,' stub. A blank/short
    // payload would signal a failed composite.
    expect(probe.png).not.toBeNull();
    expect(probe.png?.prefix).toBe("data:image/png;base64,");
    expect(probe.png?.length ?? 0).toBeGreaterThan(1000);

    // GeoJSON: both overlay layers' features merged.
    expect(probe.geojson?.features).toBe(2);

    // Share-link: encode -> URL -> decode round-trips the view (incl. center).
    expect(probe.share?.ok).toBe(true);
  });
});
