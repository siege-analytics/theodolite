/* SPDX-License-Identifier: Apache-2.0 */
import {
  QueryBuilder,
  type Field,
  type RuleGroupType,
} from "react-querybuilder";
import type { QueryGroup } from "@theodolite/core";
import { queryGroupFromUnknown } from "@theodolite/query";
import { OPERATORS } from "./queryBuilder";

export function DatasetQueryEditor({
  datasets,
  queryDatasetId,
  onQueryDatasetId,
  editQuery,
  onEditQuery,
  builderFields,
  builderQuery,
  onWhere,
}: {
  readonly datasets: readonly { readonly id: string; readonly title: string }[];
  readonly queryDatasetId: string;
  readonly onQueryDatasetId: (id: string) => void;
  readonly editQuery: boolean;
  readonly onEditQuery: () => void;
  readonly builderFields: Field[];
  readonly builderQuery: RuleGroupType;
  readonly onWhere: (datasetId: string, group: QueryGroup) => void;
}) {
  return (
    <>
      <div className="controls">
        <label>
          Dataset query
          <select
            value={queryDatasetId}
            onChange={(event) => onQueryDatasetId(event.target.value)}
          >
            {datasets.map((dataset) => (
              <option key={dataset.id} value={dataset.id}>
                {dataset.title}
              </option>
            ))}
          </select>
        </label>
      </div>
      {editQuery ? (
        <QueryBuilder
          fields={builderFields}
          operators={OPERATORS}
          query={builderQuery}
          onQueryChange={(next: RuleGroupType) => {
            const group = queryGroupFromUnknown(next);
            if (!group) {
              return;
            }
            onWhere(queryDatasetId, group);
          }}
        />
      ) : (
        <p>
          <button type="button" onClick={onEditQuery}>
            Edit dataset query
          </button>
        </p>
      )}
    </>
  );
}
