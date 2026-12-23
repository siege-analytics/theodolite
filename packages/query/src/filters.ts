/* SPDX-License-Identifier: Apache-2.0 */
import type {
  DashboardFilter,
  QueryGroup,
  QueryRule,
  QuerySpec,
} from "@theodolite/core";
import { queryGroupHasRules } from "./spec";

const IDENTITY_FIELDS: ReadonlySet<string> = new Set(["geoid", "name"]);

export type AmountParse =
  | { readonly status: "empty" }
  | { readonly status: "ok"; readonly value: number }
  | { readonly status: "invalid" };

export function parseAmountInput(text: string): AmountParse {
  const trimmed = text.trim();
  if (trimmed === "") {
    return { status: "empty" };
  }
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < 0) {
    return { status: "invalid" };
  }
  return { status: "ok", value };
}

function isEmptyValue(value: QueryRule["value"]): boolean {
  if (value === "") {
    return true;
  }
  return Array.isArray(value) && value.length === 0;
}

export function fieldsOnQuery(query: QuerySpec): ReadonlySet<string> {
  const fields = new Set(IDENTITY_FIELDS);
  for (const select of query.select) {
    fields.add(select.field);
    fields.add(select.as);
  }
  return fields;
}

function andRules(
  base: QueryGroup | undefined,
  rules: readonly QueryRule[],
): QueryGroup | undefined {
  if (rules.length === 0) {
    return queryGroupHasRules(base) ? base : undefined;
  }
  if (!queryGroupHasRules(base) || base === undefined) {
    return { combinator: "and", rules: [...rules] };
  }
  return { combinator: "and", rules: [base, ...rules] };
}

export function applyDashboardFilters(
  query: QuerySpec,
  filters: readonly DashboardFilter[],
): {
  readonly query: QuerySpec;
  readonly skipped: readonly DashboardFilter[];
} {
  const available = fieldsOnQuery(query);
  const skipped: DashboardFilter[] = [];
  const whereRules: QueryRule[] = [];
  let geography = query.geography;
  for (const filter of filters) {
    if (isEmptyValue(filter.value)) {
      continue;
    }
    if (filter.field === "geography.vintage") {
      geography = { ...geography, vintage: String(filter.value) };
      continue;
    }
    if (!available.has(filter.field)) {
      skipped.push(filter);
      continue;
    }
    whereRules.push({
      field: filter.field,
      operator: filter.operator,
      value: filter.value,
    });
  }
  const where = andRules(query.where, whereRules);
  return {
    query: {
      select: query.select,
      geography,
      grain: query.grain,
      ...(query.order ? { order: query.order } : {}),
      ...(query.limit !== undefined ? { limit: query.limit } : {}),
      ...(where ? { where } : {}),
    },
    skipped,
  };
}
