/* SPDX-License-Identifier: Apache-2.0 */
import type {
  FeatureCollection,
  PanelSpec,
  QueryResponse,
  TemporalWindowResponse,
} from "@theodolite/core";
import { isBasemapId, measureKeys } from "@theodolite/geo";
import { defaultLayoutForIndex, shiftLayout } from "@theodolite/query";
import { ChoroplethMap } from "./ChoroplethMap";
import { ResultBarChart } from "./ResultBarChart";
import { ResultDotPlot } from "./ResultDotPlot";
import { ResultFacetGrid } from "./ResultFacetGrid";
import { ResultHeatmap } from "./ResultHeatmap";
import { ResultStatusPanel } from "./ResultStatusPanel";
import { ResultWaveTrend } from "./ResultWaveTrend";
import { ResultHistogram } from "./ResultHistogram";
import { ResultLineChart } from "./ResultLineChart";
import { ResultPieChart } from "./ResultPieChart";
import { ResultSparkline } from "./ResultSparkline";
import { ResultRoseChart } from "./ResultRoseChart";
import { ResultSankeyChart } from "./ResultSankeyChart";
import { ResultScatterChart } from "./ResultScatterChart";
import { ResultTable } from "./ResultTable";
import { ResultTimelineChart } from "./ResultTimelineChart";
import { ResultTopNPanel } from "./ResultTopNPanel";
import { VectorOverlayMap } from "./VectorOverlayMap";

export function PanelTile({
  panel,
  datasets,
  response,
  responseError,
  overlayResponse,
  overlayError,
  overlayTitle,
  features,
  temporalResponse,
  projectionCode,
  selectedGeoid,
  onSelect,
  onPatch,
  onClearOverlay,
  onRemove,
  canRemove,
  columnLabels,
  omitCsvKeys,
  exportFormats,
  softRenderKeys,
}: {
  readonly panel: PanelSpec;
  readonly datasets: readonly { readonly id: string; readonly title: string }[];
  readonly response: QueryResponse | undefined;
  /**
   * Set when this panel's dataset query was rejected (e.g. by the client's
   * response validators). The panel shows an error state instead of staying
   * blank; the raw message is not rendered here.
   */
  readonly responseError?: string | undefined;
  readonly overlayResponse: QueryResponse | undefined;
  /**
   * Set when a map panel's overlay dataset query was rejected. The map keeps
   * rendering its own dataset and shows a notice naming the overlay.
   */
  readonly overlayError?: string | undefined;
  readonly overlayTitle: string | undefined;
  readonly features: FeatureCollection | undefined;
  /**
   * `kind === "timeline"` panels render from this instead of `response` --
   * `TemporalWindowResponse` is not `QueryResponse`-shaped.
   * Mirrors `features`'s pattern of a kind-specific
   * additional prop alongside the generic `response`.
   */
  readonly temporalResponse?: TemporalWindowResponse | undefined;
  readonly projectionCode: string;
  readonly selectedGeoid: string | undefined;
  readonly onSelect: (geoid: string | undefined) => void;
  readonly onPatch: (id: string, patch: Partial<PanelSpec>) => void;
  readonly onClearOverlay: (id: string) => void;
  readonly onRemove: (id: string) => void;
  readonly canRemove: boolean;
  readonly columnLabels?: Readonly<Record<string, string>> | undefined;
  readonly omitCsvKeys?: readonly string[] | undefined;
  readonly exportFormats?: readonly string[] | undefined;
  /** Threaded to `ResultTable`/`ResultTopNPanel`. */
  readonly softRenderKeys?: readonly string[] | undefined;
}) {
  const layout = panel.layout ?? defaultLayoutForIndex(panel.kind, 0);
  // sankey and timeline panels do not render from the dataset `response`.
  const showResponseError =
    response === undefined &&
    responseError !== undefined &&
    panel.kind !== "sankey" &&
    panel.kind !== "timeline";
  const datasetTitle =
    datasets.find((dataset) => dataset.id === panel.datasetId)?.title ??
    panel.datasetId;
  const showOverlayError =
    panel.kind === "map" &&
    overlayResponse === undefined &&
    overlayError !== undefined;
  return (
    <article
      className="tile"
      style={{
        gridColumn: `${layout.x + 1} / span ${layout.w}`,
        gridRow: `${layout.y + 1} / span ${Math.max(layout.h, 4)}`,
      }}
    >
      <header className="tile-bar">
        <strong>{panel.title}</strong>
        <select
          value={panel.datasetId}
          onChange={(event) =>
            onPatch(panel.id, { datasetId: event.target.value })
          }
        >
          {datasets.map((dataset) => (
            <option key={dataset.id} value={dataset.id}>
              {dataset.title}
            </option>
          ))}
        </select>
        {panel.kind === "map" ? (
          <>
            <select
              value={panel.overlayDatasetId ?? ""}
              onChange={(event) => {
                const value = event.target.value;
                if (!value) {
                  onClearOverlay(panel.id);
                  return;
                }
                onPatch(panel.id, { overlayDatasetId: value });
              }}
            >
              <option value="">No overlay</option>
              {datasets.map((dataset) => (
                <option key={dataset.id} value={dataset.id}>
                  overlay: {dataset.title}
                </option>
              ))}
            </select>
            <select
              value={
                // This workbench control offers only the built-in string
                // basemaps; a config-injected first-party (object) basemap has
                // no option here, so the control falls back to showing "osm".
                typeof panel.mapView?.basemap === "string"
                  ? panel.mapView.basemap
                  : "osm"
              }
              onChange={(event) => {
                const value = event.target.value;
                if (isBasemapId(value)) {
                  onPatch(panel.id, {
                    mapView: { ...panel.mapView, basemap: value },
                  });
                }
              }}
            >
              <option value="osm">OSM</option>
              <option value="osm-hot">OSM HOT</option>
              <option value="none">No basemap</option>
            </select>
            {response ? (
              <select
                value={
                  panel.mapView?.measureKey ?? measureKeys(response)[0] ?? ""
                }
                onChange={(event) =>
                  onPatch(panel.id, {
                    mapView: {
                      ...panel.mapView,
                      basemap: panel.mapView?.basemap ?? "osm",
                      measureKey: event.target.value,
                    },
                  })
                }
              >
                {measureKeys(response).map((key) => (
                  <option key={key} value={key}>
                    fill: {key}
                  </option>
                ))}
              </select>
            ) : null}
          </>
        ) : null}
        {panel.kind === "scatter" && response ? (
          <>
            <select
              value={panel.scatter?.xKey ?? measureKeys(response)[0] ?? ""}
              onChange={(event) =>
                onPatch(panel.id, {
                  scatter: {
                    ...panel.scatter,
                    xKey: event.target.value,
                    yKey: panel.scatter?.yKey,
                  },
                })
              }
            >
              {measureKeys(response).map((key) => (
                <option key={key} value={key}>
                  x: {key}
                </option>
              ))}
            </select>
            <select
              value={panel.scatter?.yKey ?? measureKeys(response)[1] ?? ""}
              onChange={(event) =>
                onPatch(panel.id, {
                  scatter: {
                    ...panel.scatter,
                    xKey: panel.scatter?.xKey,
                    yKey: event.target.value,
                  },
                })
              }
            >
              {measureKeys(response).map((key) => (
                <option key={key} value={key}>
                  y: {key}
                </option>
              ))}
            </select>
          </>
        ) : null}
        <button
          type="button"
          onClick={() =>
            onPatch(panel.id, { layout: shiftLayout(layout, "left") })
          }
        >
          Left
        </button>
        <button
          type="button"
          onClick={() =>
            onPatch(panel.id, { layout: shiftLayout(layout, "right") })
          }
        >
          Right
        </button>
        <button
          type="button"
          onClick={() =>
            onPatch(panel.id, { layout: shiftLayout(layout, "up") })
          }
        >
          Up
        </button>
        <button
          type="button"
          onClick={() =>
            onPatch(panel.id, { layout: shiftLayout(layout, "down") })
          }
        >
          Down
        </button>
        {canRemove ? (
          <button type="button" onClick={() => onRemove(panel.id)}>
            Remove
          </button>
        ) : null}
      </header>
      {showResponseError ? (
        <p role="alert" className="tile-error">
          Could not load {datasetTitle}.
        </p>
      ) : null}
      {showOverlayError ? (
        <p role="status" className="tile-notice">
          Could not load overlay {overlayTitle ?? panel.overlayDatasetId}.
        </p>
      ) : null}
      {panel.kind === "map" && response && features ? (
        <ChoroplethMap
          features={features}
          response={response}
          projectionCode={projectionCode}
          selectedGeoid={selectedGeoid}
          mapView={panel.mapView ?? { basemap: "osm" }}
          {...(overlayResponse
            ? {
                overlayResponse,
                ...(overlayTitle ? { overlayTitle } : {}),
              }
            : {})}
          onSelect={onSelect}
        />
      ) : null}
      {panel.kind === "layers" && panel.layers ? (
        <VectorOverlayMap
          layers={panel.layers.layers}
          {...(panel.layers.basemap !== undefined
            ? { basemap: panel.layers.basemap }
            : panel.mapView?.basemap !== undefined
              ? { basemap: panel.mapView.basemap }
              : {})}
          {...(panel.layers.projectionCode !== undefined
            ? { projectionCode: panel.layers.projectionCode }
            : { projectionCode })}
        />
      ) : null}
      {panel.kind === "chart" && response ? (
        <ResultBarChart
          response={response}
          selectedGeoid={selectedGeoid}
          onSelect={onSelect}
        />
      ) : null}
      {panel.kind === "line" && response ? (
        <ResultLineChart
          response={response}
          selectedGeoid={selectedGeoid}
          onSelect={onSelect}
        />
      ) : null}
      {panel.kind === "sparkline" && response ? (
        <ResultSparkline
          response={response}
          selectedGeoid={selectedGeoid}
          onSelect={onSelect}
        />
      ) : null}
      {panel.kind === "pie" && response ? (
        <ResultPieChart
          response={response}
          selectedGeoid={selectedGeoid}
          onSelect={onSelect}
        />
      ) : null}
      {panel.kind === "histogram" && response ? (
        <ResultHistogram
          response={response}
          selectedGeoid={selectedGeoid}
          onSelect={onSelect}
        />
      ) : null}
      {panel.kind === "dotPlot" && response ? (
        <ResultDotPlot
          response={response}
          selectedGeoid={selectedGeoid}
          onSelect={onSelect}
        />
      ) : null}
      {panel.kind === "facetGrid" && response ? (
        <ResultFacetGrid
          response={response}
          selectedGeoid={selectedGeoid}
          onSelect={onSelect}
        />
      ) : null}
      {panel.kind === "statusPanel" && response ? (
        <ResultStatusPanel
          response={response}
          selectedGeoid={selectedGeoid}
          onSelect={onSelect}
        />
      ) : null}
      {panel.kind === "waveTrend" && response ? (
        <ResultWaveTrend
          response={response}
          selectedGeoid={selectedGeoid}
          onSelect={onSelect}
        />
      ) : null}
      {panel.kind === "rose" && response ? (
        <ResultRoseChart
          response={response}
          selectedGeoid={selectedGeoid}
          onSelect={onSelect}
        />
      ) : null}
      {panel.kind === "heatmap" && response ? (
        <ResultHeatmap
          response={response}
          selectedGeoid={selectedGeoid}
          onSelect={onSelect}
        />
      ) : null}
      {panel.kind === "scatter" && response ? (
        <ResultScatterChart
          response={response}
          selectedGeoid={selectedGeoid}
          onSelect={onSelect}
          xKey={panel.scatter?.xKey}
          yKey={panel.scatter?.yKey}
        />
      ) : null}
      {panel.kind === "sankey" ? (
        // Nodes/links are not yet derived from `response`: QueryResponse's
        // row model (one geoid/name + measures per row) does not represent
        // a two-sided categorical flow, and live data binding to
        // /agents/{id}/beneficiaries is explicitly out of scope for this
        // panel kind. Rendering with empty
        // nodes/links exercises the panel-kind wiring (adds, routes,
        // round-trips) without inventing an unspecified response shape.
        <ResultSankeyChart
          nodes={[]}
          links={[]}
          selectedGeoid={selectedGeoid}
          onSelect={onSelect}
        />
      ) : null}
      {panel.kind === "table" && response ? (
        <ResultTable
          response={response}
          selectedGeoid={selectedGeoid}
          onSelect={onSelect}
          columnLabels={columnLabels}
          omitCsvKeys={omitCsvKeys}
          features={features}
          exportFormats={exportFormats}
          softRenderKeys={softRenderKeys}
        />
      ) : null}
      {panel.kind === "topN" && response ? (
        <ResultTopNPanel
          response={response}
          selectedGeoid={selectedGeoid}
          onSelect={onSelect}
          columnLabels={columnLabels}
          omitCsvKeys={omitCsvKeys}
          features={features}
          exportFormats={exportFormats}
          softRenderKeys={softRenderKeys}
        />
      ) : null}
      {panel.kind === "timeline" && temporalResponse ? (
        <ResultTimelineChart
          response={temporalResponse}
          selectedKey={selectedGeoid}
          onSelect={onSelect}
        />
      ) : null}
    </article>
  );
}
