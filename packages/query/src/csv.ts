/* SPDX-License-Identifier: Apache-2.0 */
import type { QueryCell, QueryResponse } from "@theodolite/core";

function csvCell(value: QueryCell | undefined): string {
  if (value === null || value === undefined) {
    return "";
  }
  const text = String(value);
  if (/[",\n]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

export function csvFromResponse(
  response: QueryResponse,
  omitKeys: readonly string[] = [],
): string {
  const skip = new Set(omitKeys);
  const keys = response.columns
    .map((column) => column.key)
    .filter((key) => !skip.has(key));
  const header = keys.map(csvCell).join(",");
  const rows = response.rows.map((row) =>
    keys.map((key) => csvCell(row[key])).join(","),
  );
  return [header, ...rows].join("\n");
}
