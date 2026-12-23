/* SPDX-License-Identifier: Apache-2.0 */
import type { QueryResponse } from "@theodolite/core";

/**
 * A plain-language notice for `QueryResponse.suppression` -- the backend
 * already computes and sends this signal when a money-gate or
 * order-neutralization applied to a result (server-enforced gates; the
 * frontend must not silently drop gating signals). Shared between
 * `ResultTopNPanel` and `ResultTable` -- its own file, not either of theirs, purely to avoid
 * duplicating one implementation for two call sites. (`ResultTopNPanel`
 * already imports `ResultTable` one-directionally; defining this inside
 * `ResultTable` and importing it from there would NOT have been a circular
 * import -- a dependency edge is only circular if the import runs both
 * ways, and no reverse edge exists here. A separate file was still the
 * cleaner choice, just not for that reason.)
 */
export function SuppressionNotice({
  suppression,
}: {
  readonly suppression: QueryResponse["suppression"];
}) {
  if (!suppression?.applied) {
    return null;
  }
  return (
    <p className="suppression-notice" role="status">
      Some results are suppressed ({suppression.rule}
      {suppression.affectedRows > 0
        ? `, ${suppression.affectedRows} row(s) affected`
        : ""}
      ).
    </p>
  );
}
