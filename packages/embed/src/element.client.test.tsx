// @vitest-environment jsdom
/* SPDX-License-Identifier: Apache-2.0 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

// Mock ./mount so connecting the element doesn't spin up React/OpenLayers; we
// only assert which per-element client/createClient the element forwards to
// mount() (the #43 fix for the shared module-global client factory).
const { mountSpy } = vi.hoisted(() => ({
  mountSpy: vi.fn<(el: HTMLElement, options: unknown) => () => void>(
    () => () => {},
  ),
}));
vi.mock("./mount", () => ({
  mount: (el: HTMLElement, options: unknown) => mountSpy(el, options),
  mountVectorOverlay: vi.fn<() => () => void>(() => () => {}),
}));

import { defineTheodoliteDashboard, THEODOLITE_DASHBOARD_TAG } from "./element";

beforeAll(() => {
  defineTheodoliteDashboard();
});

afterEach(() => {
  mountSpy.mockClear();
  document.body.innerHTML = "";
});

type ElementWithClient = HTMLElement & {
  client?: unknown;
  createClient?: unknown;
};

function connect(
  configure: (el: ElementWithClient) => void,
): ElementWithClient {
  const el = document.createElement(
    THEODOLITE_DASHBOARD_TAG,
  ) as ElementWithClient;
  el.setAttribute("data-source-url", "/theodolite/v0");
  configure(el);
  document.body.appendChild(el); // triggers connectedCallback
  return el;
}

function optionsAt(call: number): Record<string, unknown> {
  return mountSpy.mock.calls[call]?.[1] as Record<string, unknown>;
}

describe("<theodolite-dashboard> per-element client injection (#43)", () => {
  it("forwards a per-element createClient factory to mount()", () => {
    const createClient = vi.fn();
    connect((el) => {
      el.createClient = createClient;
    });
    expect(optionsAt(0).createClient).toBe(createClient);
    expect(optionsAt(0).client).toBeUndefined();
  });

  it("forwards a per-element ready client to mount()", () => {
    const client = { query: vi.fn() };
    connect((el) => {
      el.client = client;
    });
    expect(optionsAt(0).client).toBe(client);
  });

  it("does NOT collide: two elements each forward their OWN factory (not a shared global)", () => {
    const a = vi.fn();
    const b = vi.fn();
    connect((el) => {
      el.createClient = a;
    });
    connect((el) => {
      el.createClient = b;
    });
    expect(optionsAt(0).createClient).toBe(a);
    expect(optionsAt(1).createClient).toBe(b);
  });

  it("forwards neither key when the element injects nothing (unchanged default path)", () => {
    connect(() => {});
    expect(optionsAt(0).client).toBeUndefined();
    expect(optionsAt(0).createClient).toBeUndefined();
  });
});
