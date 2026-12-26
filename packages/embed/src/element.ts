/* SPDX-License-Identifier: Apache-2.0 */
import type {
  AgentPageSpec,
  DashboardSpec,
  MultiLayerMapSpec,
} from "@theodolite/core";
import {
  agentPageFromUnknown,
  dashboardFromUnknown,
  multiLayerMapSpecFromUnknown,
} from "@theodolite/query";
import { mount, mountVectorOverlay } from "./mount";

export const THEODOLITE_DASHBOARD_TAG = "theodolite-dashboard";
export const THEODOLITE_VECTOR_OVERLAY_TAG = "theodolite-vector-overlay";

/**
 * Parse the raw `overlay-spec` attribute JSON into a validated
 * {@link MultiLayerMapSpec} (the host-fed vector-overlay stage), or `undefined`
 * for malformed JSON / a payload no layer survives (shares the one runtime
 * validator `multiLayerMapSpecFromUnknown`). `undefined` degrades the element
 * to drawing nothing, mirroring `<theodolite-dashboard>`'s blank fallback.
 */
export function overlaySpecFromRawJson(
  raw: string | null,
): MultiLayerMapSpec | undefined {
  if (!raw) {
    return undefined;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return undefined;
  }
  return multiLayerMapSpecFromUnknown(parsed);
}

/**
 * Parse the raw `dashboard-spec` attribute JSON into whichever spec shape it
 * matches: `AgentPageSpec` and `DashboardSpec`
 * are mutually exclusive on required fields (`entity`/`map`/`facets` vs.
 * `panels`), so a well-formed payload can only ever validate against one --
 * `agentPageFromUnknown` is tried first purely so the (rare, currently
 * hypothetical) case of a payload satisfying both shapes' required fields
 * has a single, documented, tested winner (AgentPage) rather than depending
 * on statement order alone. Malformed JSON or a payload matching neither
 * shape returns both fields undefined, which `mount()` renders as today's
 * blank QueryWorkbench fallback.
 */
export function specsFromRawJson(raw: string | null): {
  readonly dashboardSpec: DashboardSpec | undefined;
  readonly agentPageSpec: AgentPageSpec | undefined;
} {
  if (!raw) {
    return { dashboardSpec: undefined, agentPageSpec: undefined };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { dashboardSpec: undefined, agentPageSpec: undefined };
  }
  const agentPageSpec = agentPageFromUnknown(parsed);
  if (agentPageSpec) {
    return { dashboardSpec: undefined, agentPageSpec };
  }
  return {
    dashboardSpec: dashboardFromUnknown(parsed),
    agentPageSpec: undefined,
  };
}

export function defineTheodoliteDashboard(): void {
  if (customElements.get(THEODOLITE_DASHBOARD_TAG)) {
    return;
  }
  customElements.define(
    THEODOLITE_DASHBOARD_TAG,
    class TheodoliteDashboard extends HTMLElement {
      #unmount: (() => void) | undefined;

      connectedCallback(): void {
        const dataSourceUrl = this.getAttribute("data-source-url");
        if (!dataSourceUrl) {
          return;
        }
        const { dashboardSpec, agentPageSpec } = specsFromRawJson(
          this.getAttribute("dashboard-spec"),
        );
        this.#unmount = mount(this, {
          dataSourceUrl,
          dashboardSpec,
          agentPageSpec,
          authToken: this.getAttribute("auth-token") ?? undefined,
        });
      }

      disconnectedCallback(): void {
        this.#unmount?.();
      }
    },
  );
}

export function defineTheodoliteVectorOverlay(): void {
  if (customElements.get(THEODOLITE_VECTOR_OVERLAY_TAG)) {
    return;
  }
  customElements.define(
    THEODOLITE_VECTOR_OVERLAY_TAG,
    class TheodoliteVectorOverlay extends HTMLElement {
      #unmount: (() => void) | undefined;

      connectedCallback(): void {
        // Host-fed inline layers only — no data-source-url, no backend. A
        // malformed/empty `overlay-spec` draws nothing (degrade), not an error.
        const spec = overlaySpecFromRawJson(this.getAttribute("overlay-spec"));
        if (!spec) {
          return;
        }
        this.#unmount = mountVectorOverlay(this, spec);
      }

      disconnectedCallback(): void {
        this.#unmount?.();
      }
    },
  );
}
