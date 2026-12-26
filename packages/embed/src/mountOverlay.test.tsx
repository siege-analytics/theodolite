// @vitest-environment jsdom
/* SPDX-License-Identifier: Apache-2.0 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, within } from "@testing-library/react";
import type { LayerSpec } from "@theodolite/core";

// VectorOverlayMap mounts a real OpenLayers map, which this repo's jsdom cannot
// instantiate (same toolchain gap as ChoroplethMap). Stub it with a marker that
// echoes the props the embed passes, so the MOUNT wiring (layers/basemap/
// projection handed through, unmount tears down) is observable without OL. The
// real rendering + legend/toggle behaviour is covered OL-free by
// OverlayLegend.test.tsx and geo/overlay.test.ts.
vi.mock("@theodolite/react", () => ({
  VectorOverlayMap: (props: {
    readonly layers: readonly LayerSpec[];
    readonly basemap?: unknown;
    readonly projectionCode?: string;
  }) => (
    <div data-testid="vom">
      <span data-testid="vom-ids">
        {props.layers.map((l) => l.id).join(",")}
      </span>
      <span data-testid="vom-basemap">{String(props.basemap)}</span>
      <span data-testid="vom-projection">{String(props.projectionCode)}</span>
    </div>
  ),
  // The embed bundle also imports these from @theodolite/react via mount.tsx;
  // stub them as inert so the module graph resolves under the mock.
  AgentPage: () => null,
  QueryWorkbench: () => null,
}));

import { mountVectorOverlay } from "./mount";
import {
  defineTheodoliteVectorOverlay,
  overlaySpecFromRawJson,
  THEODOLITE_VECTOR_OVERLAY_TAG,
} from "./element";

afterEach(cleanup);

const point = {
  type: "Feature",
  geometry: { type: "Point", coordinates: [-97.7, 30.5] },
  properties: {},
};

describe("mountVectorOverlay", () => {
  it("renders VectorOverlayMap with the given layers, basemap and projection", () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    let unmount!: () => void;
    act(() => {
      unmount = mountVectorOverlay(el, {
        layers: [
          { id: "pin", label: "Store", kind: "point", geojson: point },
          {
            id: "catchment",
            label: "Trade area",
            kind: "polygon",
            geojson: point,
          },
        ],
        basemap: "none",
        projectionCode: "EPSG:5070",
      });
    });
    expect(within(el).getByTestId("vom")).toBeTruthy();
    expect(within(el).getByTestId("vom-ids").textContent).toBe("pin,catchment");
    expect(within(el).getByTestId("vom-basemap").textContent).toBe("none");
    expect(within(el).getByTestId("vom-projection").textContent).toBe(
      "EPSG:5070",
    );

    // Tamper target: the returned unmount must actually tear the map down.
    act(() => unmount());
    expect(within(el).queryByTestId("vom")).toBeNull();
  });
});

describe("overlaySpecFromRawJson", () => {
  const valid = JSON.stringify({
    basemap: "none",
    projectionCode: "EPSG:5070",
    layers: [{ id: "pin", label: "Store", kind: "point", geojson: point }],
  });

  it("validates a well-formed spec", () => {
    const spec = overlaySpecFromRawJson(valid);
    expect(spec?.layers.map((l) => l.id)).toEqual(["pin"]);
    expect(spec?.basemap).toBe("none");
    expect(spec?.projectionCode).toBe("EPSG:5070");
  });

  // Tamper targets: each degrade path must return undefined (draw nothing),
  // never throw or fabricate a spec.
  it("returns undefined for null/empty attribute", () => {
    expect(overlaySpecFromRawJson(null)).toBeUndefined();
    expect(overlaySpecFromRawJson("")).toBeUndefined();
  });

  it("returns undefined for malformed JSON", () => {
    expect(overlaySpecFromRawJson("{not json")).toBeUndefined();
  });

  it("returns undefined when no layer survives validation", () => {
    expect(
      overlaySpecFromRawJson(JSON.stringify({ layers: [] })),
    ).toBeUndefined();
    expect(
      overlaySpecFromRawJson(JSON.stringify({ layers: [{ id: "x" }] })),
    ).toBeUndefined();
  });
});

describe("<theodolite-vector-overlay> custom element", () => {
  it("mounts the overlay from a valid overlay-spec attribute", () => {
    defineTheodoliteVectorOverlay();
    const el = document.createElement(THEODOLITE_VECTOR_OVERLAY_TAG);
    el.setAttribute(
      "overlay-spec",
      JSON.stringify({
        basemap: "none",
        layers: [{ id: "pin", label: "Store", kind: "point", geojson: point }],
      }),
    );
    act(() => {
      document.body.appendChild(el);
    });
    expect(within(el as HTMLElement).getByTestId("vom-ids").textContent).toBe(
      "pin",
    );
    act(() => {
      el.remove();
    });
  });

  it("draws nothing for a malformed overlay-spec (degrade, no throw)", () => {
    defineTheodoliteVectorOverlay();
    const el = document.createElement(THEODOLITE_VECTOR_OVERLAY_TAG);
    el.setAttribute("overlay-spec", "{not json");
    act(() => {
      document.body.appendChild(el);
    });
    expect(within(el as HTMLElement).queryByTestId("vom")).toBeNull();
    el.remove();
  });
});
