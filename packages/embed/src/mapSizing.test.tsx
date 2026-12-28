// @vitest-environment jsdom
/* SPDX-License-Identifier: Apache-2.0 */
/*
 * Regression guard for the blank-map bug (storeminder #4277/#4276 + #4278):
 * the OpenLayers target divs collapsed to 0px because the component wrappers
 * had no height and defaulted to height:auto, so a sized outer host never
 * cascaded down to the map.
 *
 * jsdom does no layout (offsetHeight is always 0), so this cannot assert px.
 * What it CAN do — and what pins the fix — is resolve the CASCADE: with the
 * shipped `theodolite-embed.css` attached, does the map host actually receive
 * the full-height flex-fill declaration through the real nested DOM the
 * storeminder hosts build? The `control` blocks (same DOM, no stylesheet)
 * prove the collapsed shape is the default, so these assertions go RED if the
 * CSS is removed or stops matching — they are not self-fulfilling.
 *
 * The authoritative non-zero-px + features-draw proof is a real-browser
 * render of the committed demo harness (packages/embed/demo/map-sizing.html);
 * jsdom cannot mount OpenLayers (same gap noted in VectorOverlayMap.tsx).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// Read the SHIPPED stylesheet off disk (vitest does not process `.css`
// imports, so `?raw` yields an empty string). This ties the guard to the real
// artifact the embed inlines, not a copy pasted into the test.
const embedCss = readFileSync(
  join(import.meta.dirname, "theodolite-embed.css"),
  "utf8",
);

function style(el: Element, prop: string): string {
  return el.ownerDocument
    .defaultView!.getComputedStyle(el)
    .getPropertyValue(prop);
}

function attachEmbedCss(): void {
  const tag = document.createElement("style");
  tag.id = "embed-css";
  tag.textContent = embedCss;
  document.head.appendChild(tag);
}

/** Portal trade-area: `#sm-ta-ol`(360px) > theodolite-vector-overlay(100%) >
 * section.vector-overlay > div.vector-overlay-map. The component tree mounts
 * INTO the custom element, so the A8-scoped rules are keyed on that tag — the
 * chain is rooted under a real `theodolite-vector-overlay`, as in production. */
function buildPortalChain(): { section: Element; map: Element } {
  const host = document.createElement("div");
  host.style.height = "360px";
  host.innerHTML =
    '<theodolite-vector-overlay style="display:block;height:100%">' +
    '<section class="vector-overlay">' +
    '<div class="vector-overlay-map"></div>' +
    '<div class="overlay-legend"></div></section></theodolite-vector-overlay>';
  document.body.appendChild(host);
  return {
    section: host.querySelector(".vector-overlay")!,
    map: host.querySelector(".vector-overlay-map")!,
  };
}

/** Market map (AgentPage): box(560px) > .agent-page > .agent-page-overlay > .vector-overlay > .vector-overlay-map. */
function buildMarketChain(): {
  page: Element;
  overlay: Element;
  map: Element;
} {
  const box = document.createElement("div");
  box.style.height = "560px";
  // AgentPage renders `.agent-page` INSIDE <theodolite-dashboard> in production,
  // so the A8-scoped rules match; the chain is rooted under that tag here too.
  box.innerHTML =
    '<theodolite-dashboard style="display:block;height:100%">' +
    '<div class="agent-page">' +
    '<header class="agent-page-header"><h2>t</h2></header>' +
    '<div class="agent-page-map"><p>placeholder</p></div>' +
    '<div class="agent-page-overlay"><section class="vector-overlay">' +
    '<div class="vector-overlay-map"></div></section></div>' +
    '<div class="agent-page-facets"></div></div></theodolite-dashboard>';
  document.body.appendChild(box);
  return {
    page: box.querySelector(".agent-page")!,
    overlay: box.querySelector(".agent-page-overlay")!,
    map: box.querySelector(".vector-overlay-map")!,
  };
}

/**
 * Composite market map (sm#4275): box(560px) > .agent-page >
 * .agent-page-map > .vector-overlay > (.vector-overlay-map + .layer-control-panel),
 * then a sibling .agent-page-facets. This is the shape AgentPage renders when a
 * spec carries BOTH map + layers: the VectorOverlayMap draws INSIDE the map
 * region, not in a separate .agent-page-overlay.
 */
function buildCompositeChain(): {
  mapRegion: Element;
  map: Element;
  facets: Element;
} {
  const box = document.createElement("div");
  box.style.height = "560px";
  box.innerHTML =
    '<theodolite-dashboard style="display:block;height:100%">' +
    '<div class="agent-page">' +
    '<header class="agent-page-header"><h2>t</h2></header>' +
    '<div class="agent-page-map"><section class="vector-overlay">' +
    '<div class="vector-overlay-map"></div>' +
    '<div class="layer-control-panel"></div></section></div>' +
    '<div class="agent-page-facets"><section>f</section></div>' +
    "</div></theodolite-dashboard>";
  document.body.appendChild(box);
  return {
    mapRegion: box.querySelector(".agent-page-map")!,
    map: box.querySelector(".vector-overlay-map")!,
    facets: box.querySelector(".agent-page-facets")!,
  };
}

afterEach(() => {
  document.head.querySelector("#embed-css")?.remove();
  document.body.innerHTML = "";
});

describe("embed map-host sizing (blank-map regression)", () => {
  describe("control: without the embed stylesheet the hosts collapse", () => {
    it("portal OL target does NOT get the fill declaration", () => {
      const { section, map } = buildPortalChain();
      // The bug shape: wrapper is height:auto (not a full-height flex column)
      // and the map does not grow, so it collapses to its 0px content.
      expect(style(section, "display")).not.toBe("flex");
      expect(style(map, "flex-grow")).not.toBe("1");
    });

    it("market OL target does NOT get the fill declaration", () => {
      const { page, map } = buildMarketChain();
      expect(style(page, "display")).not.toBe("flex");
      expect(style(map, "flex-grow")).not.toBe("1");
    });
  });

  describe("with the embed stylesheet the sizing cascades to the OL target", () => {
    beforeEach(attachEmbedCss);

    it("portal: wrapper is a full-height flex column and the map fills with a floor", () => {
      const { section, map } = buildPortalChain();
      expect(style(section, "display")).toBe("flex");
      expect(style(section, "flex-direction")).toBe("column");
      expect(style(section, "height")).toBe("100%");
      // The OL target grows to fill and never collapses below the floor.
      expect(style(map, "flex-grow")).toBe("1");
      expect(style(map, "min-height")).toBe("200px");
    });

    it("market: height cascades agent-page -> overlay -> vector-overlay -> OL target", () => {
      const { page, overlay, map } = buildMarketChain();
      expect(style(page, "display")).toBe("flex");
      expect(style(page, "height")).toBe("100%");
      // The overlay region carries a defined height so facets can't starve it.
      expect(style(overlay, "display")).toBe("flex");
      expect(style(overlay, "flex-grow")).toBe("1");
      expect(style(overlay, "min-height")).toBe("440px");
      // And the leaf OL target still fills + floors.
      expect(style(map, "flex-grow")).toBe("1");
      expect(style(map, "min-height")).toBe("200px");
    });

    it("composite: the map region (.agent-page-map holding the OL target) floors at 440px so it is not letterboxed by the facet stack", () => {
      const { mapRegion, map, facets } = buildCompositeChain();
      // sm#4275 composite: the VectorOverlayMap renders INSIDE .agent-page-map,
      // which also holds the #59-F layer-control panel. The region must floor
      // high enough that (region - panel) leaves the OL target drawable rather
      // than collapsing to the wide strip Dheeraj saw.
      expect(style(mapRegion, "display")).toBe("flex");
      expect(style(mapRegion, "flex-grow")).toBe("1");
      expect(style(mapRegion, "min-height")).toBe("440px");
      // The OL target still fills + floors inside that region.
      expect(style(map, "flex-grow")).toBe("1");
      expect(style(map, "min-height")).toBe("200px");
      // Facets never grow and may shrink to 0 (scroll their own overflow), so a
      // long facet list cannot push the map region below its floor.
      expect(style(facets, "flex-grow")).toBe("0");
      expect(style(facets, "overflow")).toBe("auto");
    });
  });
});

/** Full dashboard: theodolite-dashboard > section > div.board > article.tile (a map tile
 *  whose body carries a `.choropleth` OL target) — the DashboardSpec→DashboardCanvas DOM. */
function buildDashboardChain(): {
  board: Element;
  tile: Element;
  map: Element;
} {
  const box = document.createElement("div");
  box.innerHTML =
    '<theodolite-dashboard style="display:block">' +
    "<section>" +
    '<div class="board">' +
    '<article class="tile"><header class="tile-bar">m</header>' +
    '<div class="choropleth"></div></article>' +
    "</div></section></theodolite-dashboard>";
  document.body.appendChild(box);
  return {
    board: box.querySelector(".board")!,
    tile: box.querySelector(".tile")!,
    map: box.querySelector(".choropleth")!,
  };
}

describe("embed dashboard-grid sizing (#4206 v3 / sm#4199)", () => {
  afterEach(() => {
    document.head.querySelector("#embed-css")?.remove();
    document.body.innerHTML = "";
  });

  it("control: WITHOUT the embed stylesheet the .board is not a grid", () => {
    const { board } = buildDashboardChain();
    expect(style(board, "display")).not.toBe("grid");
  });

  it("with the stylesheet the .board is a 12-col grid and tiles are flex columns with a filling map", () => {
    attachEmbedCss();
    const { board, tile, map } = buildDashboardChain();
    expect(style(board, "display")).toBe("grid");
    expect(style(board, "grid-template-columns")).toContain("repeat(12");
    // The tile is a flex column so its map body fills the grid cell...
    expect(style(tile, "display")).toBe("flex");
    expect(style(tile, "flex-direction")).toBe("column");
    // ...and the OL target inside grows to fill + never collapses below the floor.
    expect(style(map, "flex-grow")).toBe("1");
    expect(style(map, "min-height")).toBe("200px");
  });
});
