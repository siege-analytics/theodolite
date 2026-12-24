/* SPDX-License-Identifier: Apache-2.0 */
import { StrictMode, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import type {
  DashboardSpec,
  DataSourceClientLike,
  MapRendererId,
} from "@theodolite/core";
import { DataSourceClient } from "@theodolite/core";
import { dashboardFromUnknown } from "@theodolite/query";
import { AgentPage, QueryWorkbench } from "@theodolite/react";
import { MapLibreChoroplethMap } from "@theodolite/react/maplibre";
import { demoAgentPageSpec } from "./demoAgentPage";
import "react-querybuilder/dist/query-builder.css";
import "./style.css";

/**
 * VITE_DATA_SOURCE_URL is optional (see .env.example). Unset: keep the
 * zero-config local dev experience, talking to the in-repo mock backend
 * on :8787 via the Vite dev proxy (vite.config.ts). Set: talk to any
 * backend that implements the data-source contract
 * (docs/contract/data-source-contract-v0.md) at that mount point. There is
 * no implicit remote default on purpose -- a local `pnpm dev` should never
 * reach a real deployment without an explicit opt-in.
 */
function buildDataSource(): DataSourceClientLike {
  const dataSourceUrl: string | undefined = import.meta.env
    .VITE_DATA_SOURCE_URL;
  return new DataSourceClient(dataSourceUrl || "http://127.0.0.1:8787");
}

const root = document.getElementById("root");
if (!root) {
  throw new Error("missing #root");
}

function specFromHash(): DashboardSpec | undefined {
  const raw = window.location.hash.replace(/^#/, "");
  if (raw === "") {
    return undefined;
  }
  try {
    return dashboardFromUnknown(JSON.parse(decodeURIComponent(raw)));
  } catch {
    return undefined;
  }
}

function writeHash(spec: DashboardSpec): void {
  const next = `#${encodeURIComponent(JSON.stringify(spec))}`;
  if (window.location.hash !== next) {
    history.replaceState(null, "", next);
  }
}

function Playground({ client }: { readonly client: DataSourceClientLike }) {
  const [view, setView] = useState<"workbench" | "agent">("workbench");
  const [renderer, setRenderer] = useState<MapRendererId>("openlayers");
  // Stable reference: AgentPage's dataset-fetch effect keys on the datasets
  // array identity, so a spec rebuilt every render would refetch in a loop.
  const agentSpec = useMemo(() => demoAgentPageSpec(), []);
  return (
    <main>
      <h1>Theodolite playground</h1>
      <p>
        Draught: query, map, bar, rose, table, dashboard filters, copy/load
        spec. The URL hash stores the spec. Click a county to select it. Run
        both apps with <code>pnpm dev</code>. Embed host:
        <a href="/embed.html">/embed.html</a>.
      </p>
      <nav className="playground-views">
        <button
          type="button"
          className={view === "workbench" ? "active" : undefined}
          onClick={() => setView("workbench")}
        >
          Workbench
        </button>
        <button
          type="button"
          className={view === "agent" ? "active" : undefined}
          onClick={() => setView("agent")}
        >
          Agent page
        </button>
      </nav>
      {view === "agent" ? (
        <fieldset className="playground-renderer">
          <legend>Map renderer</legend>
          <label>
            <input
              type="radio"
              name="renderer"
              value="openlayers"
              checked={renderer === "openlayers"}
              onChange={() => setRenderer("openlayers")}
            />
            OpenLayers (default, equal-area)
          </label>
          <label>
            <input
              type="radio"
              name="renderer"
              value="maplibre"
              checked={renderer === "maplibre"}
              onChange={() => setRenderer("maplibre")}
            />
            MapLibre-GL (Web-Mercator)
          </label>
        </fieldset>
      ) : null}
      {view === "workbench" ? (
        <QueryWorkbench
          client={client}
          initialSpec={specFromHash()}
          onSpecChange={writeHash}
        />
      ) : (
        <AgentPage
          client={client}
          spec={agentSpec}
          {...(renderer === "maplibre"
            ? { renderer: MapLibreChoroplethMap }
            : {})}
        />
      )}
    </main>
  );
}

createRoot(root).render(
  <StrictMode>
    <Playground client={buildDataSource()} />
  </StrictMode>,
);
