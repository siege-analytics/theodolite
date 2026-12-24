/* SPDX-License-Identifier: Apache-2.0 */
import { createRoot } from "react-dom/client";
import type {
  AgentPageSpec,
  DashboardSpec,
  DataSourceClientLike,
} from "@theodolite/core";
import { DataSourceClient } from "@theodolite/core";
import { AgentPage, QueryWorkbench } from "@theodolite/react";
import type { ChoroplethRenderer } from "@theodolite/react";
import "react-querybuilder/dist/query-builder.css";

/**
 * Builds a client for a data-source URL. Hosts whose backend does not speak
 * the generic data-source contract verbatim supply their own factory (an
 * adapter that translates their API into `DataSourceClientLike`); the
 * default is the plain contract client.
 */
export type DataSourceClientFactory = (
  dataSourceUrl: string,
  authToken: string | undefined,
) => DataSourceClientLike;

export interface MountOptions {
  /**
   * A ready client injected by the host. When present it is used as-is and
   * `dataSourceUrl`, `authToken` and `createClient` are ignored.
   */
  readonly client?: DataSourceClientLike | undefined;
  /** Contract mount point; required when no `client` is injected. */
  readonly dataSourceUrl?: string | undefined;
  readonly authToken?: string | undefined;
  /**
   * Per-call factory override. Falls back to the module-level factory set
   * with `setDataSourceClientFactory`, then to the plain `DataSourceClient`.
   */
  readonly createClient?: DataSourceClientFactory | undefined;
  readonly dashboardSpec?: DashboardSpec | undefined;
  readonly agentPageSpec?: AgentPageSpec | undefined;
  /**
   * Choropleth renderer for the AgentPage map stage. Injected as a component
   * (like `client`), so this module never imports a map engine itself and the
   * embed bundle stays engine-agnostic: a host wanting MapLibre imports
   * `MapLibreChoroplethMap` from "@theodolite/react/maplibre" and passes it
   * here. Omitted => AgentPage's default OpenLayers renderer. Ignored for the
   * QueryWorkbench (dashboardSpec) path.
   */
  readonly renderer?: ChoroplethRenderer | undefined;
}

const plainClientFactory: DataSourceClientFactory = (
  dataSourceUrl,
  authToken,
) => new DataSourceClient(dataSourceUrl, { authToken });

let defaultClientFactory: DataSourceClientFactory = plainClientFactory;

/**
 * Sets the factory used when a caller (including the
 * `<theodolite-dashboard>` custom element, which only has a
 * `data-source-url` attribute) does not inject a client. Pass `undefined`
 * to restore the plain contract client.
 */
export function setDataSourceClientFactory(
  factory: DataSourceClientFactory | undefined,
): void {
  defaultClientFactory = factory ?? plainClientFactory;
}

/** Resolves the client `mount()` renders against, per `MountOptions`. */
export function resolveClient(options: MountOptions): DataSourceClientLike {
  if (options.client) {
    return options.client;
  }
  if (!options.dataSourceUrl) {
    throw new Error(
      "theodolite-embed mount(): provide either `client` or `dataSourceUrl`.",
    );
  }
  const factory = options.createClient ?? defaultClientFactory;
  return factory(options.dataSourceUrl, options.authToken);
}

export function mount(el: HTMLElement, options: MountOptions): () => void {
  const client = resolveClient(options);
  const root = createRoot(el);
  // agentPageSpec wins when both are present (element.ts only ever sets one,
  // per its own precedence -- see the comment there -- but this function
  // does not re-derive that invariant, it just applies it, so this branch
  // is the single place the precedence is enforced regardless of caller).
  root.render(
    options.agentPageSpec ? (
      <AgentPage
        client={client}
        spec={options.agentPageSpec}
        {...(options.renderer ? { renderer: options.renderer } : {})}
      />
    ) : (
      <QueryWorkbench client={client} initialSpec={options.dashboardSpec} />
    ),
  );
  return () => {
    root.unmount();
  };
}
