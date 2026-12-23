/* SPDX-License-Identifier: Apache-2.0 */
import type { QueryResponse } from "@theodolite/core";

export function valuesByGeoid(
  response: QueryResponse,
  measureKey: string,
): Map<string, number> {
  const values = new Map<string, number>();
  for (const row of response.rows) {
    const geoid = row["geoid"];
    const value = row[measureKey];
    if (typeof geoid === "string" && typeof value === "number") {
      values.set(geoid, value);
    }
  }
  return values;
}

export function firstMeasureKey(response: QueryResponse): string | undefined {
  return response.columns.find(
    (column) => column.key !== "geoid" && column.key !== "name",
  )?.key;
}

export function measureKeys(response: QueryResponse): readonly string[] {
  return response.columns
    .filter((column) => column.key !== "geoid" && column.key !== "name")
    .map((column) => column.key);
}

export function resolveMeasureKey(
  response: QueryResponse,
  preferred?: string | undefined,
): string | undefined {
  const keys = measureKeys(response);
  if (preferred !== undefined && keys.includes(preferred)) {
    return preferred;
  }
  return keys[0];
}

export function legendStops(
  domain: readonly [number, number],
  count = 5,
): readonly number[] {
  const steps = Math.max(count, 1);
  const [min, max] = domain;
  if (steps === 1 || min === max) {
    return Array.from({ length: steps }, () => min);
  }
  return Array.from(
    { length: steps },
    (_, index) => min + ((max - min) * index) / (steps - 1),
  );
}

export function hoverLabel(
  name: string,
  measureKey: string | undefined,
  value: number | undefined,
): string {
  if (measureKey === undefined || value === undefined) {
    return name;
  }
  return `${name}: ${measureKey} ${Math.round(value)}`;
}

export interface GeoidJoinRow {
  readonly geoid: string;
  readonly left: number | undefined;
  readonly right: number | undefined;
}

export function joinByGeoid(
  left: QueryResponse,
  right: QueryResponse,
): GeoidJoinRow[] {
  const leftKey = firstMeasureKey(left);
  const rightKey = firstMeasureKey(right);
  const leftValues = leftKey
    ? valuesByGeoid(left, leftKey)
    : new Map<string, number>();
  const rightValues = rightKey
    ? valuesByGeoid(right, rightKey)
    : new Map<string, number>();
  const geoids = new Set([...leftValues.keys(), ...rightValues.keys()]);
  return [...geoids].sort().map((geoid) => ({
    geoid,
    left: leftValues.get(geoid),
    right: rightValues.get(geoid),
  }));
}

export function extentOf(
  values: Map<string, number>,
): readonly [number, number] | undefined {
  if (values.size === 0) {
    return undefined;
  }
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const value of values.values()) {
    if (value < min) {
      min = value;
    }
    if (value > max) {
      max = value;
    }
  }
  return [min, max];
}
