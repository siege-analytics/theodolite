/* SPDX-License-Identifier: Apache-2.0 */
import type {
  Capabilities,
  FeatureCollection,
  QueryCell,
  QueryGroup,
  QueryResponse,
  QueryRule,
  QuerySpec,
  Registry,
} from "@theodolite/core";

export interface CountyRow {
  readonly geoid: string;
  readonly name: string;
  readonly contributions2022: number;
  readonly contributions2024: number;
  readonly mhi2022: number;
  readonly mhi2024: number;
}

export const COUNTIES: readonly CountyRow[] = [
  {
    geoid: "48029",
    name: "Bexar",
    contributions2022: 210_400,
    contributions2024: 318_200,
    mhi2022: 62_100,
    mhi2024: 64_800,
  },
  {
    geoid: "48113",
    name: "Dallas",
    contributions2022: 890_200,
    contributions2024: 1_102_440,
    mhi2022: 65_400,
    mhi2024: 68_210,
  },
  {
    geoid: "48201",
    name: "Harris",
    contributions2022: 1_540_000,
    contributions2024: 1_880_300,
    mhi2022: 63_800,
    mhi2024: 66_450,
  },
  {
    geoid: "48453",
    name: "Travis",
    contributions2022: 980_110,
    contributions2024: 1_284_500,
    mhi2022: 75_900,
    mhi2024: 78_310,
  },
  {
    geoid: "48491",
    name: "Williamson",
    contributions2022: 340_800,
    contributions2024: 402_118,
    mhi2022: 92_400,
    mhi2024: 96_044,
  },
];

export const REGISTRY: Registry = {
  vocabularyVersion: "civic-ontology/1.x",
  fields: [
    {
      id: "contributions.amount",
      label: "Contribution amount",
      type: "money",
      unit: "USD",
      aggregations: ["sum", "mean", "count"],
      levels: ["county"],
      vintages: ["2022", "2024"],
      temporal: "cycle",
      suppressionClass: "bucketed",
      provenance: "mock",
      description: "Synthetic itemized contribution totals.",
    },
    {
      id: "acs.median_household_income",
      label: "Median household income",
      type: "money",
      unit: "USD",
      aggregations: ["value"],
      levels: ["county"],
      vintages: ["2022", "2024"],
      temporal: "vintage",
      suppressionClass: "public",
      provenance: "mock",
    },
  ],
  dimensions: [{ id: "party", label: "Party", values: ["DEM", "REP", "OTH"] }],
};

function box(
  lon: number,
  lat: number,
  delta = 0.32,
): FeatureCollection["features"][number]["geometry"] {
  return {
    type: "Polygon",
    coordinates: [
      [
        [lon - delta, lat - delta],
        [lon + delta, lat - delta],
        [lon + delta, lat + delta],
        [lon - delta, lat + delta],
        [lon - delta, lat - delta],
      ],
    ],
  };
}

const COUNTY_CENTERS: Readonly<Record<string, readonly [number, number]>> = {
  "48029": [-98.5, 29.43],
  "48113": [-96.8, 32.78],
  "48201": [-95.39, 29.76],
  "48453": [-97.74, 30.27],
  "48491": [-97.61, 30.65],
};

export type CountyGeometryKind = "seat-box" | "point";

export function countyFeatures(
  geometry: CountyGeometryKind = "seat-box",
): FeatureCollection {
  return {
    type: "FeatureCollection",
    features: COUNTIES.map((county) => {
      const center = COUNTY_CENTERS[county.geoid] ?? [-97.5, 31];
      return {
        type: "Feature" as const,
        id: county.geoid,
        properties: { geoid: county.geoid, name: county.name },
        geometry:
          geometry === "point"
            ? { type: "Point" as const, coordinates: [center[0], center[1]] }
            : box(center[0], center[1]),
      };
    }),
  };
}

export const CAPABILITIES: Capabilities = {
  entitlement: "public",
  suppression: { kThreshold: 10, buckets: "geometric" },
  restrictedSurfacesExist: true,
  projections: {
    equalArea: "EPSG:5070",
    webMercator: "EPSG:3857",
    default: "EPSG:5070",
  },
  levels: ["county"],
  vintages: ["2022", "2024"],
  geometryKinds: ["seat-box", "point", "boundary"],
  export: {
    formats: ["csv", "geojson"],
    restrictedFieldsExportable: false,
  },
};

function measure(
  county: CountyRow,
  field: string,
  vintage: string,
): number | null {
  if (field === "contributions.amount") {
    return vintage === "2022"
      ? county.contributions2022
      : county.contributions2024;
  }
  if (field === "acs.median_household_income") {
    return vintage === "2022" ? county.mhi2022 : county.mhi2024;
  }
  return null;
}

function compare(a: unknown, b: unknown, direction: "asc" | "desc"): number {
  const left = typeof a === "number" ? a : 0;
  const right = typeof b === "number" ? b : 0;
  const delta = left - right;
  return direction === "asc" ? delta : -delta;
}

function rowKey(
  field: string,
  spec: QuerySpec,
  row: Record<string, QueryCell>,
): string | undefined {
  if (Object.hasOwn(row, field)) {
    return field;
  }
  const select = spec.select.find(
    (item) => item.field === field || item.as === field,
  );
  if (select && Object.hasOwn(row, select.as)) {
    return select.as;
  }
  return undefined;
}

function asList(value: QueryRule["value"]): ReadonlyArray<unknown> {
  if (Array.isArray(value)) {
    return value;
  }
  return [value];
}

function matchRule(
  row: Record<string, QueryCell>,
  rule: QueryRule,
  spec: QuerySpec,
): boolean {
  const key = rowKey(rule.field, spec, row);
  if (key === undefined) {
    return true;
  }
  const cell = row[key];
  const { operator, value } = rule;
  if (value === "" || (Array.isArray(value) && value.length === 0)) {
    return true;
  }
  if (operator === "in") {
    return asList(value).some((item) => item === cell);
  }
  if (operator === "notIn") {
    return asList(value).every((item) => item !== cell);
  }
  if (
    operator === "between" &&
    Array.isArray(value) &&
    typeof cell === "number"
  ) {
    const low =
      typeof value[0] === "number" ? value[0] : Number.NEGATIVE_INFINITY;
    const high =
      typeof value[1] === "number" ? value[1] : Number.POSITIVE_INFINITY;
    return cell >= low && cell <= high;
  }
  if (operator === "=") {
    return cell === value;
  }
  if (operator === "!=") {
    return cell !== value;
  }
  if (typeof cell !== "number" || typeof value !== "number") {
    return true;
  }
  if (operator === ">") {
    return cell > value;
  }
  if (operator === ">=") {
    return cell >= value;
  }
  if (operator === "<") {
    return cell < value;
  }
  if (operator === "<=") {
    return cell <= value;
  }
  return true;
}

function matchGroup(
  row: Record<string, QueryCell>,
  group: QueryGroup,
  spec: QuerySpec,
): boolean {
  if (group.rules.length === 0) {
    return true;
  }
  const results = group.rules.map((rule) =>
    "combinator" in rule
      ? matchGroup(row, rule, spec)
      : matchRule(row, rule, spec),
  );
  return group.combinator === "and"
    ? results.every(Boolean)
    : results.some(Boolean);
}

export function runQuery(spec: QuerySpec): QueryResponse {
  const vintage = spec.geography.vintage;
  const extent = spec.geography.extent;
  const matched = COUNTIES.filter((county) => {
    if (extent && extent.length > 0 && !extent.includes(county.geoid)) {
      return false;
    }
    return true;
  });

  const columns: QueryResponse["columns"] = [
    { key: "geoid", type: "geoid", level: spec.geography.level },
    { key: "name", type: "string" },
    ...spec.select.map((select) => ({
      key: select.as,
      type: "money" as const,
    })),
  ];

  const rows = matched.map((county) => {
    const row: Record<string, string | number | boolean | null> = {
      geoid: county.geoid,
      name: county.name,
    };
    for (const select of spec.select) {
      row[select.as] = measure(county, select.field, vintage);
    }
    return row;
  });

  const where = spec.where;
  const filtered = where
    ? rows.filter((row) => matchGroup(row, where, spec))
    : rows;

  const ordered = spec.order
    ? [...filtered].sort((left, right) => {
        for (const order of spec.order ?? []) {
          const delta = compare(
            left[order.field],
            right[order.field],
            order.direction,
          );
          if (delta !== 0) {
            return delta;
          }
        }
        return 0;
      })
    : filtered;

  const limited =
    spec.limit === undefined ? ordered : ordered.slice(0, spec.limit);

  return {
    columns,
    rows: limited,
    total: filtered.length,
    suppression: {
      applied: false,
      rule: "k>=10",
      affectedRows: 0,
    },
  };
}
