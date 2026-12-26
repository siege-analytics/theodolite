/* SPDX-License-Identifier: Apache-2.0 */
import type {
  AgentPageSpec,
  DashboardSpec,
  DataSourceClientLike,
  MultiLayerMapSpec,
} from "@theodolite/core";
import {
  agentPageFromUnknown,
  dashboardFromUnknown,
  multiLayerMapSpecFromUnknown,
} from "@theodolite/query";
import { mount, mountVectorOverlay } from "./mount";
import type { DataSourceClientFactory } from "./mount";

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

      /**
       * Bearer token for the data source, set as a JS PROPERTY
       * (`el.authToken = "..."`) rather than an attribute, so the secret never
       * lives in the serialized DOM. This is the RECOMMENDED channel; it is
       * preferred over the `auth-token` attribute when both are present. Set it
       * before the element connects (there is no attribute/property observer
       * that re-mounts on change). See the `auth-token` note below.
       */
      authToken: string | undefined;

      /**
       * Per-element data-source client injection, set as JS PROPERTIES before
       * the element connects. Lets two `<theodolite-dashboard>` elements on one
       * page talk to DIFFERENT backends/adapters instead of being forced to
       * share the module-global factory (`setDataSourceClientFactory`). An
       * injected `client` is used as-is; otherwise `createClient` builds one;
       * otherwise the module-global default applies (precedence matches
       * `mount()`'s `resolveClient`). Both default to undefined, so an element
       * that sets neither behaves exactly as before.
       */
      client: DataSourceClientLike | undefined;
      createClient: DataSourceClientFactory | undefined;

      connectedCallback(): void {
        const dataSourceUrl = this.getAttribute("data-source-url");
        if (!dataSourceUrl) {
          return;
        }
        const { dashboardSpec, agentPageSpec } = specsFromRawJson(
          this.getAttribute("dashboard-spec"),
        );
        // Prefer the non-reflected `authToken` PROPERTY over the `auth-token`
        // ATTRIBUTE. A token in a reflected DOM attribute is readable by any
        // script/extension on the page and serializes into any HTML snapshot
        // (error reporters, SSR dumps), so the attribute is DISCOURAGED and
        // kept only for back-compat; hosts should set the property instead.
        const authToken =
          this.authToken ?? this.getAttribute("auth-token") ?? undefined;
        this.#unmount = mount(this, {
          dataSourceUrl,
          dashboardSpec,
          agentPageSpec,
          authToken,
          ...(this.client ? { client: this.client } : {}),
          ...(this.createClient ? { createClient: this.createClient } : {}),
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
