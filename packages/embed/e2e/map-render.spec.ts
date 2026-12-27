/* SPDX-License-Identifier: Apache-2.0 */
import { test, expect } from "@playwright/test";

// #45 — the authoritative OL render gate. Loads the committed demo harness
// (demo/map-sizing.html) which mounts <theodolite-vector-overlay> in BOTH
// storeminder host shapes (portal #sm-ta-ol @360px + market AgentPage chain
// @560px) against the freshly built bundle, then reads window.__mapProbe().
// A sized-but-blank canvas (the #36 regression) has drawnPixels === 0, so each
// assertion goes RED on the pre-fix shape and GREEN once the map draws.
type HostProbe = {
  hasCanvas: boolean;
  canvasHeight: number | null;
  viewportHeight: number | null;
  drawnPixels: number | string | null;
};

test.describe("OL render gate — maps draw in the storeminder host shapes (#45)", () => {
  test("both the portal and market hosts draw a non-zero, non-blank OL canvas", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.goto("/demo/map-sizing.html?src=../dist/theodolite-embed.js");
    await page.waitForFunction(
      () => (window as unknown as { __mapReady?: boolean }).__mapReady === true,
      undefined,
      { timeout: 30_000 },
    );
    // Let OpenLayers' rAF render loop settle so the canvas is painted.
    await page.waitForTimeout(800);

    const probe = JSON.parse(
      await page.evaluate(() =>
        (window as unknown as { __mapProbe: () => string }).__mapProbe(),
      ),
    ) as {
      portal: HostProbe;
      market: HostProbe;
      composite: HostProbe;
      compositeHasChoroplethLegend: boolean;
      compositeHasLayerPanel: boolean;
      hostProbeOverlayHeight: number | null;
    };

    expect(errors, `no page errors: ${errors.join(" | ")}`).toEqual([]);

    // A8 containment (#40): our scoped sizing rules must NOT reach a host-page
    // element that reuses our class names outside any theodolite-* element. The
    // host-probe `.agent-page-overlay` must stay content-sized, never the 320px
    // flex floor our rule imposes inside the embed — proving the rules don't leak.
    expect(
      probe.hostProbeOverlayHeight ?? 0,
      "A8: scoped rules do not size a host-page .agent-page-overlay",
    ).toBeLessThan(320);

    for (const host of ["portal", "market", "composite"] as const) {
      const m = probe[host];
      expect(m.hasCanvas, `${host}: OL canvas present`).toBe(true);
      expect(
        m.canvasHeight ?? 0,
        `${host}: canvas backing height > 0`,
      ).toBeGreaterThan(0);
      expect(
        m.viewportHeight ?? 0,
        `${host}: OL viewport height > 0`,
      ).toBeGreaterThan(0);
      expect(
        typeof m.drawnPixels === "number" ? m.drawnPixels : 0,
        `${host}: drew non-transparent pixels (not a blank canvas)`,
      ).toBeGreaterThan(0);
    }

    // #4275 co-render: the composite host draws ONE canvas carrying the
    // choropleth base BENEATH the overlays, AND keeps the #59-F panel. The
    // non-zero drawnPixels above already proves the canvas painted; these prove
    // BOTH the choropleth (its classed legend) and the overlay machinery (the
    // layer-control panel) are present together.
    expect(
      probe.compositeHasChoroplethLegend,
      "composite: choropleth classed legend present (choropleth base rendered)",
    ).toBe(true);
    expect(
      probe.compositeHasLayerPanel,
      "composite: #59-F layer-control panel present (overlays preserved)",
    ).toBe(true);
    // The choropleth BASE actually filled the canvas: its graduated polygons
    // cover most of the map (~13k drawn px here), whereas an overlay-only render
    // (a single store pin) paints only tens of px. A threshold well above a
    // pin-only count fails if the choropleth base silently stops drawing — so
    // this is not satisfied by the overlays alone.
    expect(
      typeof probe.composite.drawnPixels === "number"
        ? probe.composite.drawnPixels
        : 0,
      "composite: choropleth base filled the canvas (not just the overlay pin)",
    ).toBeGreaterThan(2000);
  });
});
