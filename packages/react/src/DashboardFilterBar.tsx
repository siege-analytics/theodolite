/* SPDX-License-Identifier: Apache-2.0 */
import type { GeometryKind } from "@theodolite/core";

export function DashboardFilterBar({
  level,
  levels,
  onLevel,
  vintage,
  vintages,
  onVintage,
  geometryKind,
  geometryKinds,
  onGeometryKind,
  limit,
  onLimit,
  placeGeoid,
  places,
  onPlace,
  minAmount,
  onMinAmount,
  skipNotes,
}: {
  readonly level: string;
  readonly levels: readonly string[];
  readonly onLevel: (value: string) => void;
  readonly vintage: string;
  readonly vintages: readonly string[];
  readonly onVintage: (value: string) => void;
  readonly geometryKind: GeometryKind;
  readonly geometryKinds: readonly GeometryKind[];
  readonly onGeometryKind: (value: GeometryKind) => void;
  readonly limit: number;
  readonly onLimit: (value: number) => void;
  readonly placeGeoid: string;
  readonly places: readonly { readonly geoid: string; readonly name: string }[];
  readonly onPlace: (value: string) => void;
  readonly minAmount: string;
  readonly onMinAmount: (value: string) => void;
  readonly skipNotes: readonly string[];
}) {
  return (
    <>
      <div className="controls">
        <label>
          Dashboard grain
          <span className="hint">
            level / vintage / geometry apply to all datasets
          </span>
        </label>
        <label>
          Level
          <select
            value={level}
            onChange={(event) => onLevel(event.target.value)}
          >
            {levels.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <label>
          Vintage
          <select
            value={vintage}
            onChange={(event) => onVintage(event.target.value)}
          >
            {vintages.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <label>
          Geometry
          <select
            value={geometryKind}
            onChange={(event) =>
              onGeometryKind(event.target.value as GeometryKind)
            }
          >
            {geometryKinds.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <label>
          Limit
          <input
            type="number"
            min={1}
            value={limit}
            onChange={(event) => {
              const next = Number(event.target.value);
              onLimit(Number.isFinite(next) ? Math.max(1, next) : 1);
            }}
          />
        </label>
      </div>
      <div className="controls">
        <label>
          Dashboard filters
          <span className="hint">
            AND onto every dataset that has the field
          </span>
        </label>
        <label>
          County
          <select
            value={placeGeoid}
            onChange={(event) => onPlace(event.target.value)}
          >
            <option value="">All counties</option>
            {places.map((place) => (
              <option key={place.geoid} value={place.geoid}>
                {place.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Min contributions
          <input
            type="number"
            min={0}
            placeholder="any"
            value={minAmount}
            onChange={(event) => onMinAmount(event.target.value)}
          />
        </label>
      </div>
      {skipNotes.length > 0 ? (
        <ul className="skip-notes">
          {skipNotes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
