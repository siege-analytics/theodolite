/* SPDX-License-Identifier: Apache-2.0 */
import type {
  FeatureCollection,
  PanelKind,
  PanelSpec,
  QueryResponse,
} from "@theodolite/core";
import { PanelTile } from "./PanelTile";

export function DashboardCanvas({
  panels,
  datasets,
  responses,
  responseErrors,
  features,
  projectionCode,
  selectedGeoid,
  onSelect,
  onPatch,
  onClearOverlay,
  onRemove,
  onAdd,
  columnLabels,
  omitCsvKeys,
  exportFormats,
  softRenderKeys,
}: {
  readonly panels: readonly PanelSpec[];
  readonly datasets: readonly { readonly id: string; readonly title: string }[];
  readonly responses: Readonly<Record<string, QueryResponse>>;
  /** Per-dataset query rejections, keyed by dataset id like `responses`. */
  readonly responseErrors?: Readonly<Record<string, string>> | undefined;
  readonly features: FeatureCollection | undefined;
  readonly projectionCode: string;
  readonly selectedGeoid: string | undefined;
  readonly onSelect: (geoid: string | undefined) => void;
  readonly onPatch: (id: string, patch: Partial<PanelSpec>) => void;
  readonly onClearOverlay: (id: string) => void;
  readonly onRemove: (id: string) => void;
  readonly onAdd: (kind: PanelKind) => void;
  readonly columnLabels?: Readonly<Record<string, string>> | undefined;
  readonly omitCsvKeys?: readonly string[] | undefined;
  readonly exportFormats?: readonly string[] | undefined;
  /** Threaded to `PanelTile`. */
  readonly softRenderKeys?: readonly string[] | undefined;
}) {
  return (
    <>
      <div className="controls">
        <button type="button" onClick={() => onAdd("map")}>
          Add map
        </button>
        <button type="button" onClick={() => onAdd("chart")}>
          Add chart
        </button>
        <button type="button" onClick={() => onAdd("line")}>
          Add line
        </button>
        <button type="button" onClick={() => onAdd("rose")}>
          Add rose
        </button>
        <button type="button" onClick={() => onAdd("scatter")}>
          Add scatter
        </button>
        <button type="button" onClick={() => onAdd("sankey")}>
          Add sankey
        </button>
        <button type="button" onClick={() => onAdd("table")}>
          Add table
        </button>
        <button type="button" onClick={() => onAdd("topN")}>
          Add top N
        </button>
      </div>
      <div className="board">
        {panels.map((panel) => {
          const overlayId = panel.overlayDatasetId;
          return (
            <PanelTile
              key={panel.id}
              panel={panel}
              datasets={datasets}
              response={responses[panel.datasetId]}
              responseError={responseErrors?.[panel.datasetId]}
              overlayResponse={
                overlayId && overlayId !== panel.datasetId
                  ? responses[overlayId]
                  : undefined
              }
              overlayError={
                overlayId && overlayId !== panel.datasetId
                  ? responseErrors?.[overlayId]
                  : undefined
              }
              overlayTitle={
                datasets.find((dataset) => dataset.id === overlayId)?.title
              }
              features={features}
              projectionCode={projectionCode}
              selectedGeoid={selectedGeoid}
              onSelect={onSelect}
              onPatch={onPatch}
              onClearOverlay={onClearOverlay}
              onRemove={onRemove}
              canRemove={panels.length > 1}
              columnLabels={columnLabels}
              omitCsvKeys={omitCsvKeys}
              exportFormats={exportFormats}
              softRenderKeys={softRenderKeys}
            />
          );
        })}
      </div>
      {panels.length === 0 ? <p>Loading results...</p> : null}
    </>
  );
}
