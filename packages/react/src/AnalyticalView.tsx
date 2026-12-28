/* SPDX-License-Identifier: Apache-2.0 */
import { useEffect, useMemo, useRef, useState } from "react";
import type {
  AnalyticalViewSpec,
  Capabilities,
  DataSourceClientLike,
  FeatureCollection,
  PanelKind,
  PanelSpec,
  QueryResponse,
  Registry,
} from "@theodolite/core";
import { BREAKS_METHODS, type BreaksMethod } from "@theodolite/geo";
import { columnLabelsFromRegistry } from "@theodolite/query";
import { RAMP_NAMES, type RampName } from "./choroplethPaint";
import { MapExportControl } from "./MapExportControl";
import { PanelTile } from "./PanelTile";
import { VectorOverlayMap } from "./VectorOverlayMap";

/** Class-count choices for the #4206 v3 breaks control. */
const CLASS_COUNTS = [3, 4, 5, 6, 7] as const;
/** Human labels for the breaks + ramp menus. */
const BREAKS_LABELS: Record<BreaksMethod, string> = {
  quantile: "Quantile (equal count)",
  equalInterval: "Equal interval",
};
const RAMP_LABELS: Record<RampName, string> = {
  blues: "Blues",
  greens: "Greens",
  oranges: "Oranges",
  purples: "Purples",
  viridis: "Viridis",
  cividis: "Cividis",
};

/**
 * A single, curated, INTERACTIVE analytical view (sm#4206 v3): ONE dataset shown
 * through a user-chosen VIZ TYPE and VARIABLE. It renders a viz-type `<select>`
 * (the `AnalyticalViewSpec.vizKinds`) + a variable `<select>`
 * (`spec.variables`), then the chosen viz BELOW via the existing per-kind
 * renderers — by synthesising a one-off `PanelSpec` and handing it to
 * {@link PanelTile}, so every PanelKind (map, bar, table, rose, histogram,
 * scatter, …) is reachable with zero per-kind code here.
 *
 * Data path mirrors {@link AgentPage}: resolve registry/capabilities (for the
 * projection), fetch `/features` for the geography (map vizzes need geometry),
 * and run `dataset.query` ONCE. Switching viz type is a pure re-render; changing
 * the VARIABLE is a client-side PROJECTION of that one response down to
 * `geoid/name + the chosen column` — the bar/rose/histogram renderers plot their
 * response's first measure, so projecting makes the picked variable the one they
 * show (and the map keys on it via `mapView.measureKey`). No re-query on switch.
 *
 * Read-only: `PanelTile`'s edit affordances (`onPatch`/`onRemove`, add/remove)
 * are inert no-ops here — the viz type and variable come from THIS component's
 * selects, not the tile. Governance stays the server's job (the data-source
 * contract gates every `/query`); this is a staff-only surface.
 */
export function AnalyticalView({
  client,
  spec,
}: {
  readonly client: DataSourceClientLike;
  readonly spec: AnalyticalViewSpec;
}) {
  const [registry, setRegistry] = useState<Registry | undefined>();
  const [capabilities, setCapabilities] = useState<Capabilities | undefined>();
  const [projectionCode, setProjectionCode] = useState("EPSG:5070");
  const [features, setFeatures] = useState<FeatureCollection | undefined>();
  const [response, setResponse] = useState<QueryResponse | undefined>();
  const [error, setError] = useState<string | undefined>();
  const [ready, setReady] = useState(false);
  const [selectedGeoid, setSelectedGeoid] = useState<string | undefined>();

  const [kind, setKind] = useState<PanelKind>(
    spec.defaultKind ?? spec.vizKinds[0]!,
  );
  const [variableKey, setVariableKey] = useState<string>(
    spec.defaultVariable ?? spec.variables[0]!.key,
  );
  // #4206 v3 breaks + colour controls — live choropleth styling for the "map" viz.
  const [breaksMethod, setBreaksMethod] = useState<BreaksMethod>("quantile");
  const [classCount, setClassCount] = useState<number>(5);
  const [ramp, setRamp] = useState<RampName>("blues");
  // The body holds the active viz; for the "map" viz its OL canvases live here, so the
  // #82 MapExportControl composites its PNG from this ref (component-agnostic).
  const bodyRef = useRef<HTMLDivElement | null>(null);

  // registry + capabilities → projection (same invariant AgentPage relies on).
  useEffect(() => {
    let cancelled = false;
    setReady(false);
    setRegistry(undefined);
    setCapabilities(undefined);
    setResponse(undefined);
    setFeatures(undefined);
    void (async () => {
      try {
        const [nextRegistry, nextCapabilities] = await Promise.all([
          client.registry(),
          client.capabilities(),
        ]);
        if (cancelled) {
          return;
        }
        setRegistry(nextRegistry);
        setCapabilities(nextCapabilities);
        setProjectionCode(
          nextCapabilities.projections?.equalArea ?? "EPSG:5070",
        );
        setReady(true);
      } catch (caught: unknown) {
        if (!cancelled) {
          setError(String(caught));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [client]);

  const { level, vintage } = spec.geography;
  const geometryKind = spec.geometryKind;
  const mapLevelAdvertised = capabilities?.levels.includes(level) === true;

  // Geometry for the map viz. Fetched once per (client, geography); a non-map
  // viz simply ignores it.
  useEffect(() => {
    if (!ready || !mapLevelAdvertised) {
      setFeatures(undefined);
      return;
    }
    let cancelled = false;
    void client
      .features(level, vintage, geometryKind)
      .then((next) => {
        if (!cancelled) {
          setFeatures(next);
        }
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setFeatures(undefined);
          setError(String(caught));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [client, ready, mapLevelAdvertised, level, vintage, geometryKind]);

  // The single subject query, run ONCE; viz/variable switches re-render against it.
  useEffect(() => {
    if (!ready) {
      return;
    }
    let cancelled = false;
    void client
      .query(spec.dataset.query)
      .then((next) => {
        if (!cancelled) {
          setResponse(next);
        }
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setResponse(undefined);
          setError(String(caught));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [client, ready, spec.dataset.query]);

  const columnLabels = useMemo(
    () => columnLabelsFromRegistry(registry),
    [registry],
  );

  // Project the one response down to geoid/name + the chosen variable column, so
  // the first-measure-plotting renderers (bar/rose/histogram) show the PICKED
  // variable. The map additionally keys on it via mapView.measureKey. A response
  // that lacks the column (e.g. mid-swap) falls back to the raw response.
  const projected = useMemo<QueryResponse | undefined>(() => {
    if (!response) {
      return undefined;
    }
    const hasVar = response.columns.some((c) => c.key === variableKey);
    if (!hasVar) {
      return response;
    }
    const keptKeys = response.columns
      .map((c) => c.key)
      .filter((k) => k === "geoid" || k === "name" || k === variableKey);
    const columns = response.columns.filter((c) => keptKeys.includes(c.key));
    const rows = response.rows.map((row) => {
      const out: Record<string, unknown> = {};
      for (const k of keptKeys) {
        out[k] = (row as Record<string, unknown>)[k];
      }
      return out;
    });
    return { ...response, columns, rows } as QueryResponse;
  }, [response, variableKey]);

  const activeLabel =
    spec.variables.find((v) => v.key === variableKey)?.label ?? variableKey;

  // The synthesised one-off panel for the chosen viz + variable.
  const panel: PanelSpec = {
    id: `${spec.id}-view`,
    title: activeLabel,
    kind,
    datasetId: spec.dataset.id,
    ...(spec.layers ? { layers: spec.layers } : {}),
    mapView: {
      basemap: spec.basemap ?? "osm",
      measureKey: variableKey,
    },
  };

  const noop = () => {};

  return (
    <section className="analytical-view">
      <header className="analytical-view-controls controls">
        <h2 className="analytical-view-title">{spec.title}</h2>
        <label className="analytical-view-viz">
          <span>Visualisation</span>
          <select
            className="analytical-view-viz-select"
            value={kind}
            onChange={(event) => setKind(event.target.value as PanelKind)}
          >
            {spec.vizKinds.map((k) => (
              <option key={k} value={k}>
                {VIZ_LABELS[k] ?? k}
              </option>
            ))}
          </select>
        </label>
        {spec.variables.length > 1 ? (
          <label className="analytical-view-variable">
            <span>Variable</span>
            <select
              className="analytical-view-variable-select"
              value={variableKey}
              onChange={(event) => setVariableKey(event.target.value)}
            >
              {spec.variables.map((v) => (
                <option key={v.key} value={v.key}>
                  {v.label}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {kind === "map" && spec.layers ? (
          <>
            <label className="analytical-view-breaks">
              <span>Breaks</span>
              <select
                className="analytical-view-breaks-select"
                value={breaksMethod}
                onChange={(event) =>
                  setBreaksMethod(event.target.value as BreaksMethod)
                }
              >
                {BREAKS_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {BREAKS_LABELS[m]}
                  </option>
                ))}
              </select>
            </label>
            <label className="analytical-view-classes">
              <span>Classes</span>
              <select
                className="analytical-view-classes-select"
                value={classCount}
                onChange={(event) => setClassCount(Number(event.target.value))}
              >
                {CLASS_COUNTS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className="analytical-view-ramp">
              <span>Colour</span>
              <select
                className="analytical-view-ramp-select"
                value={ramp}
                onChange={(event) => setRamp(event.target.value as RampName)}
              >
                {RAMP_NAMES.map((r) => (
                  <option key={r} value={r}>
                    {RAMP_LABELS[r]}
                  </option>
                ))}
              </select>
            </label>
          </>
        ) : null}
      </header>
      {error ? <p role="alert">{error}</p> : null}
      <div className="analytical-view-body" ref={bodyRef}>
        {!projected ? (
          <p>Loading view…</p>
        ) : kind === "map" && spec.layers ? (
          // The "map" viz IS the host's composite (sm#4206 v2, preserved): the
          // chosen variable's choropleth BASE drawn beneath the host overlays
          // (store pin / trade-area / competitors) on ONE VectorOverlayMap, with
          // its #59-F layer panel + basemap/catchment switchers — NOT a bare
          // choropleth, NOT split into sibling panels. Switching the variable
          // re-colours the base; switching viz type swaps to the chart/table
          // renderers below. The choropleth base needs geometry, so it is passed
          // only once `features` resolved (overlay-only until then).
          <>
            <VectorOverlayMap
              layers={spec.layers.layers}
              basemap={spec.layers.basemap ?? spec.basemap ?? "none"}
              projectionCode={spec.layers.projectionCode ?? projectionCode}
              choroplethPaint={{ method: breaksMethod, classCount, ramp }}
              {...(features
                ? {
                    choropleth: {
                      features,
                      response: projected,
                      measureKey: variableKey,
                    },
                  }
                : {})}
              {...(spec.layers.basemapOptions
                ? { basemapOptions: spec.layers.basemapOptions }
                : {})}
              {...(spec.layers.catchmentOptions
                ? { catchmentOptions: spec.layers.catchmentOptions }
                : {})}
            />
            {/* #82 export, surfaced on the map viz: Download PNG (composited OL
               canvas), Download GeoJSON (choropleth features + overlays), Copy
               share-link. PDF-from-the-page = the browser Print → Save-as-PDF over
               this PNG. Composites from the body ref (the OL canvases live there). */}
            <MapExportControl
              mapContainerRef={bodyRef}
              layers={spec.layers.layers}
              filenameBase={spec.id}
              {...(features ? { features } : {})}
            />
          </>
        ) : (
          // Every non-map viz (bar/table/rose/histogram/…) renders the chosen
          // variable through the existing per-kind renderers via PanelTile.
          <PanelTile
            panel={panel}
            datasets={[{ id: spec.dataset.id, title: spec.dataset.title }]}
            response={projected}
            overlayResponse={undefined}
            overlayTitle={undefined}
            features={features}
            projectionCode={projectionCode}
            selectedGeoid={selectedGeoid}
            onSelect={setSelectedGeoid}
            onPatch={noop}
            onClearOverlay={noop}
            onRemove={noop}
            canRemove={false}
            columnLabels={columnLabels}
            exportFormats={capabilities?.export?.formats}
          />
        )}
      </div>
    </section>
  );
}

/** Human labels for the viz-type switcher (falls back to the raw PanelKind). */
const VIZ_LABELS: Partial<Record<PanelKind, string>> = {
  map: "Thematic map",
  table: "Table",
  chart: "Bar chart",
  line: "Line chart",
  rose: "Rose plot",
  scatter: "Scatter",
  histogram: "Histogram",
  pie: "Pie",
  dotPlot: "Dot plot",
  sparkline: "Sparkline",
  topN: "Top-N",
  heatmap: "Heatmap",
};
