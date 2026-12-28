/* SPDX-License-Identifier: Apache-2.0 */
import type {
  AgentPageSpec,
  AnalyticalViewSpec,
  DashboardSpec,
  DataSourceClientLike,
  MultiLayerMapSpec,
} from "@theodolite/core";
import {
  agentPageFromUnknown,
  analyticalViewFromUnknown,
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
 * matches: `AgentPageSpec`, `AnalyticalViewSpec` and `DashboardSpec` are
 * mutually exclusive on required fields (`entity`/`map`/`facets` vs.
 * `vizKinds`+`variables` vs. `panels`), so a well-formed payload can only ever
 * validate against one -- they are tried in a fixed, documented, tested order
 * (AgentPage, then AnalyticalView, then Dashboard) so the (rare, currently
 * hypothetical) case of a payload satisfying more than one shape's required
 * fields has a single winner rather than depending on statement order alone.
 * Malformed JSON or a payload matching none returns all fields undefined,
 * which `mount()` renders as today's blank QueryWorkbench fallback.
 */
export function specsFromRawJson(raw: string | null): {
  readonly dashboardSpec: DashboardSpec | undefined;
  readonly agentPageSpec: AgentPageSpec | undefined;
  readonly analyticalViewSpec: AnalyticalViewSpec | undefined;
} {
  const none = {
    dashboardSpec: undefined,
    agentPageSpec: undefined,
    analyticalViewSpec: undefined,
  };
  if (!raw) {
    return none;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return none;
  }
  const agentPageSpec = agentPageFromUnknown(parsed);
  if (agentPageSpec) {
    return { ...none, agentPageSpec };
  }
  const analyticalViewSpec = analyticalViewFromUnknown(parsed);
  if (analyticalViewSpec) {
    return { ...none, analyticalViewSpec };
  }
  return {
    ...none,
    dashboardSpec: dashboardFromUnknown(parsed),
  };
}

export function defineTheodoliteDashboard(): void {
  if (customElements.get(THEODOLITE_DASHBOARD_TAG)) {
    return;
  }
  customElements.define(
    THEODOLITE_DASHBOARD_TAG,
    class TheodoliteDashboard extends HTMLElement {
      // A2 (#40): the attributes re-read on every (re)render, so a host that
      // swaps one after mount gets fresh content instead of a silently-stale
      // first render. The `authToken`/`client`/`createClient` PROPERTIES are not
      // attributes and are not observed — they are read at (re)mount time, so
      // set them before connect (or change an observed attribute to force a
      // re-render).
      static get observedAttributes(): readonly string[] {
        return ["data-source-url", "dashboard-spec", "auth-token"];
      }

      #unmount: (() => void) | undefined;
      #connected = false;

      /**
       * Bearer token for the data source, set as a JS PROPERTY
       * (`el.authToken = "..."`) rather than an attribute, so the secret never
       * lives in the serialized DOM. This is the RECOMMENDED channel; it is
       * preferred over the `auth-token` attribute when both are present. Read at
       * each (re)mount; as a property it has no change observer, so set it
       * before the element connects. See the `auth-token` note below.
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
        this.#connected = true;
        this.#render();
      }

      // Re-mount when an observed attribute changes AFTER connect. Guarded on
      // `#connected`: the initial attribute-upgrade callbacks fire BEFORE
      // connectedCallback, so this skips them (connectedCallback does the first
      // mount) — no early mount, no double mount. A change while detached is
      // ignored and picked up by connectedCallback's re-render on reattach.
      attributeChangedCallback(): void {
        if (this.#connected) {
          this.#render();
        }
      }

      disconnectedCallback(): void {
        this.#connected = false;
        this.#unmount?.();
        this.#unmount = undefined;
      }

      #render(): void {
        // Tear down any prior mount FIRST, so a re-render never stacks two React
        // roots / OL maps, and so clearing `data-source-url` blanks the element
        // rather than leaving stale content.
        this.#unmount?.();
        this.#unmount = undefined;
        const dataSourceUrl = this.getAttribute("data-source-url");
        if (!dataSourceUrl) {
          return;
        }
        const { dashboardSpec, agentPageSpec, analyticalViewSpec } =
          specsFromRawJson(this.getAttribute("dashboard-spec"));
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
          analyticalViewSpec,
          authToken,
          ...(this.client ? { client: this.client } : {}),
          ...(this.createClient ? { createClient: this.createClient } : {}),
        });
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
      // A2 (#40): `overlay-spec` re-reads on change, so a host that swaps the
      // host-fed layers after mount sees them instead of a stale first render.
      static get observedAttributes(): readonly string[] {
        return ["overlay-spec"];
      }

      #unmount: (() => void) | undefined;
      #connected = false;

      connectedCallback(): void {
        this.#connected = true;
        this.#render();
      }

      // See <theodolite-dashboard>: `#connected` skips the pre-connect initial
      // attribute-upgrade callbacks and ignores detached changes.
      attributeChangedCallback(): void {
        if (this.#connected) {
          this.#render();
        }
      }

      disconnectedCallback(): void {
        this.#connected = false;
        this.#unmount?.();
        this.#unmount = undefined;
      }

      #render(): void {
        // Tear down any prior mount first (no stacked OL maps on re-render).
        this.#unmount?.();
        this.#unmount = undefined;
        // Host-fed inline layers only — no data-source-url, no backend. A
        // malformed/empty `overlay-spec` draws nothing (degrade), not an error.
        const spec = overlaySpecFromRawJson(this.getAttribute("overlay-spec"));
        if (!spec) {
          return;
        }
        this.#unmount = mountVectorOverlay(this, spec);
      }
    },
  );
}
