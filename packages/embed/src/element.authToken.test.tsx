// @vitest-environment jsdom
/* SPDX-License-Identifier: Apache-2.0 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

// Replace ./mount so connecting the element doesn't spin up React/OpenLayers;
// we only assert which auth token the element hands to mount(). vi.hoisted so
// the spy exists before the hoisted vi.mock factory runs.
const { mountSpy } = vi.hoisted(() => ({
  mountSpy: vi.fn<(el: HTMLElement, options: unknown) => () => void>(
    () => () => {},
  ),
}));
vi.mock("./mount", () => ({
  mount: (el: HTMLElement, options: unknown) => mountSpy(el, options),
  mountVectorOverlay: vi.fn((): (() => void) => () => {}),
}));

import { defineTheodoliteDashboard, THEODOLITE_DASHBOARD_TAG } from "./element";

beforeAll(() => {
  defineTheodoliteDashboard();
});

afterEach(() => {
  mountSpy.mockClear();
  document.body.innerHTML = "";
});

function connectDashboard(
  configure: (el: HTMLElement & { authToken?: string }) => void,
): void {
  const el = document.createElement(THEODOLITE_DASHBOARD_TAG) as HTMLElement & {
    authToken?: string;
  };
  el.setAttribute("data-source-url", "/theodolite/v0");
  configure(el);
  document.body.appendChild(el); // triggers connectedCallback
}

function lastAuthToken(): unknown {
  const options = mountSpy.mock.calls.at(-1)?.[1] as
    { authToken?: unknown } | undefined;
  return options?.authToken;
}

describe("<theodolite-dashboard> auth token channel (#42)", () => {
  it("uses the non-reflected authToken PROPERTY when set (token never in the DOM)", () => {
    connectDashboard((el) => {
      el.authToken = "tok-from-property";
    });
    expect(mountSpy).toHaveBeenCalledTimes(1);
    expect(lastAuthToken()).toBe("tok-from-property");
  });

  it("falls back to the auth-token ATTRIBUTE for back-compat when no property is set", () => {
    connectDashboard((el) => {
      el.setAttribute("auth-token", "tok-from-attr");
    });
    expect(lastAuthToken()).toBe("tok-from-attr");
  });

  it("prefers the PROPERTY over the attribute when both are present", () => {
    connectDashboard((el) => {
      el.setAttribute("auth-token", "tok-from-attr");
      el.authToken = "tok-from-property";
    });
    expect(lastAuthToken()).toBe("tok-from-property");
  });

  it("passes undefined when neither property nor attribute is set", () => {
    connectDashboard(() => {});
    expect(lastAuthToken()).toBeUndefined();
  });
});
