// @vitest-environment jsdom
/* SPDX-License-Identifier: Apache-2.0 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

// Replace ./mount so connecting doesn't spin up React/OpenLayers. Each mount
// call returns a FRESH unmount spy so a re-mount can be proven to have torn the
// previous mount down first (A2 — no stacked roots). vi.hoisted so the spies
// exist before the hoisted vi.mock factory runs.
const { mountSpy, overlaySpy, unmounts, overlayUnmounts } = vi.hoisted(() => {
  const unmounts: Array<() => void> = [];
  const overlayUnmounts: Array<() => void> = [];
  return {
    unmounts,
    overlayUnmounts,
    mountSpy: vi.fn<(el: HTMLElement, options: unknown) => () => void>(() => {
      const u = vi.fn();
      unmounts.push(u);
      return u;
    }),
    overlaySpy: vi.fn<(el: HTMLElement, spec: unknown) => () => void>(() => {
      const u = vi.fn();
      overlayUnmounts.push(u);
      return u;
    }),
  };
});
vi.mock("./mount", () => ({
  mount: (el: HTMLElement, options: unknown) => mountSpy(el, options),
  mountVectorOverlay: (el: HTMLElement, spec: unknown) => overlaySpy(el, spec),
}));

import {
  defineTheodoliteDashboard,
  defineTheodoliteVectorOverlay,
  THEODOLITE_DASHBOARD_TAG,
  THEODOLITE_VECTOR_OVERLAY_TAG,
} from "./element";

beforeAll(() => {
  defineTheodoliteDashboard();
  defineTheodoliteVectorOverlay();
});

afterEach(() => {
  mountSpy.mockClear();
  overlaySpy.mockClear();
  unmounts.length = 0;
  overlayUnmounts.length = 0;
  document.body.innerHTML = "";
});

// Valid DashboardSpecs — the untrusted validator rejects empty datasets/panels,
// so these carry one real dataset + panel and differ only by `id`.
const QUERY = {
  select: [{ field: "contributions.amount", agg: "sum", as: "amount" }],
  geography: { level: "county", vintage: "2024" },
  grain: [],
};
const dashboardJson = (id: string) => ({
  id,
  title: `Dashboard ${id}`,
  datasets: [{ id: "map", title: "Contributions by county", query: QUERY }],
  panels: [
    {
      id: "p1",
      title: "Contributions",
      kind: "map",
      datasetId: "map",
      layout: { x: 0, y: 0, w: 6, h: 4 },
    },
  ],
});
const SPEC_A = JSON.stringify(dashboardJson("a"));
const SPEC_B = JSON.stringify(dashboardJson("b"));

function makeDashboard(): HTMLElement {
  const el = document.createElement(THEODOLITE_DASHBOARD_TAG);
  el.setAttribute("data-source-url", "/theodolite/v0");
  el.setAttribute("dashboard-spec", SPEC_A);
  return el;
}

function lastSpecId(): unknown {
  const options = mountSpy.mock.calls.at(-1)?.[1] as
    { dashboardSpec?: { id?: unknown } } | undefined;
  return options?.dashboardSpec?.id;
}

describe("<theodolite-dashboard> observedAttributes / re-mount (#40 A2)", () => {
  it("declares the host-facing attributes as observed", () => {
    const ctor = customElements.get(THEODOLITE_DASHBOARD_TAG) as unknown as {
      observedAttributes: readonly string[];
    };
    expect([...ctor.observedAttributes].sort()).toEqual(
      ["auth-token", "dashboard-spec", "data-source-url"].sort(),
    );
  });

  it("mounts exactly ONCE on connect even with attributes already set", () => {
    // The pre-connect attribute-upgrade callbacks must not mount early or
    // double-mount; only connectedCallback mounts the first time.
    document.body.appendChild(makeDashboard());
    expect(mountSpy).toHaveBeenCalledTimes(1);
    expect(lastSpecId()).toBe("a");
  });

  it("re-mounts on a dashboard-spec change, tearing the prior mount down first", () => {
    const el = makeDashboard();
    document.body.appendChild(el);
    expect(mountSpy).toHaveBeenCalledTimes(1);

    el.setAttribute("dashboard-spec", SPEC_B);
    expect(mountSpy).toHaveBeenCalledTimes(2);
    expect(lastSpecId()).toBe("b");
    // The first mount's unmount ran before the second mount (no stacked roots).
    expect(unmounts[0]).toHaveBeenCalledTimes(1);
    expect(unmounts[1]).not.toHaveBeenCalled();
  });

  it("blanks (unmounts, no re-mount) when data-source-url is removed", () => {
    const el = makeDashboard();
    document.body.appendChild(el);
    expect(mountSpy).toHaveBeenCalledTimes(1);

    el.removeAttribute("data-source-url");
    // #render tore down the mount and returned early (no url) → still 1 mount,
    // prior unmount called, element left blank rather than stale.
    expect(mountSpy).toHaveBeenCalledTimes(1);
    expect(unmounts[0]).toHaveBeenCalledTimes(1);
  });

  it("does NOT mount on an attribute change while disconnected", () => {
    const el = makeDashboard();
    document.body.appendChild(el); // mount #1
    document.body.removeChild(el); // disconnect → unmount
    mountSpy.mockClear();

    el.setAttribute("dashboard-spec", SPEC_B); // detached → ignored
    expect(mountSpy).not.toHaveBeenCalled();

    document.body.appendChild(el); // reconnect → re-render with current attrs
    expect(mountSpy).toHaveBeenCalledTimes(1);
    expect(lastSpecId()).toBe("b");
  });
});

describe("<theodolite-vector-overlay> observedAttributes / re-mount (#40 A2)", () => {
  const OVERLAY_A = JSON.stringify({
    layers: [
      {
        id: "p",
        label: "P",
        kind: "point",
        geojson: { type: "Point", coordinates: [0, 0] },
      },
    ],
  });
  const OVERLAY_B = JSON.stringify({
    layers: [
      {
        id: "q",
        label: "Q",
        kind: "point",
        geojson: { type: "Point", coordinates: [1, 1] },
      },
    ],
  });

  it("observes overlay-spec and re-mounts on change, tearing down first", () => {
    const ctor = customElements.get(
      THEODOLITE_VECTOR_OVERLAY_TAG,
    ) as unknown as { observedAttributes: readonly string[] };
    expect([...ctor.observedAttributes]).toEqual(["overlay-spec"]);

    const el = document.createElement(THEODOLITE_VECTOR_OVERLAY_TAG);
    el.setAttribute("overlay-spec", OVERLAY_A);
    document.body.appendChild(el);
    expect(overlaySpy).toHaveBeenCalledTimes(1);

    el.setAttribute("overlay-spec", OVERLAY_B);
    expect(overlaySpy).toHaveBeenCalledTimes(2);
    expect(overlayUnmounts[0]).toHaveBeenCalledTimes(1);
  });
});
