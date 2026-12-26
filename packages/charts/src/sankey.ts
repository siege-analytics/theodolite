/* SPDX-License-Identifier: Apache-2.0 */

/**
 * A node on either side of a two-sided Sankey flow (source: paying
 * committee/candidate; target: recipient or recipient-type bucket).
 */
export interface SankeyNode {
  readonly id: string;
  readonly name: string;
}

/**
 * A flow between two SankeyNodes, keyed by node id. `value` is a dollar
 * amount that has already been honest-empty-scrubbed upstream (see
 * the backend); a suppressed flow is omitted from the
 * `links` array entirely by the caller, never passed through as
 * `value: 0` -- this function does not re-derive suppression, it only
 * builds the ECharts option from whatever links it is given.
 */
export interface SankeyLink {
  readonly source: string;
  readonly target: string;
  readonly value: number;
}

/**
 * Builds an ECharts native `sankey` series option from a two-sided node
 * list and a link list keyed by node id.
 *
 * ECharts identifies sankey nodes and links by `name` (not by an
 * arbitrary id), so this function resolves each link's `source`/`target`
 * id to the corresponding node's `name` via a lookup built from `nodes`.
 * A link whose `source` or `target` id has no matching node is dropped
 * rather than passed through with an `undefined` endpoint -- this is
 * also what keeps single-side-empty input (nodes present, no resolvable
 * links, or vice versa) rendering as a valid empty-ish option instead of
 * throwing.
 */
export function sankeyOption(
  nodes: readonly SankeyNode[],
  links: readonly SankeyLink[],
): Record<string, unknown> {
  const nameById = new Map(nodes.map((node) => [node.id, node.name]));

  const data = nodes.map((node) => ({ name: node.name }));

  const seriesLinks: Array<{
    source: string;
    target: string;
    value: number;
  }> = [];
  for (const link of links) {
    const source = nameById.get(link.source);
    const target = nameById.get(link.target);
    if (source === undefined || target === undefined) {
      continue;
    }
    seriesLinks.push({ source, target, value: link.value });
  }

  return {
    tooltip: { trigger: "item" },
    series: [
      {
        type: "sankey",
        emphasis: { focus: "adjacency" },
        data,
        links: seriesLinks,
      },
    ],
  };
}
