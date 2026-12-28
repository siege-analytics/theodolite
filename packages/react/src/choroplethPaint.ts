/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Shared choropleth paint primitives — the single implementation of the
 * quantile-class fill used by BOTH `ChoroplethMap` (the standalone thematic
 * map) and `VectorOverlayMap`'s optional choropleth BASE layer (#4275: a
 * store's demographics choropleth drawn BENEATH its vector overlays on one
 * canvas). Extracted so the two renderers cannot drift apart on class count,
 * ramp, no-data colour, or the geoid→value join.
 *
 * OpenLayers-dependent (returns an OL `Style`), hence in `react`, not the
 * framework-free `geo` package; the pure class/break math stays in
 * `@theodolite/geo` (`quantileBreaks`/`classIndexOf`/`legendClasses`) and is
 * reused here.
 */
import type { QueryResponse } from "@theodolite/core";
import {
  BIVARIATE_NO_DATA_COLOR,
  bivariateByGeoid,
  breaksFor,
  classIndexOf,
  legendClasses,
  valuesByGeoid,
  type BreaksMethod,
} from "@theodolite/geo";
import {
  interpolateBlues,
  interpolateCividis,
  interpolateGreens,
  interpolateOranges,
  interpolatePurples,
  interpolateViridis,
} from "d3-scale-chromatic";
import Circle from "ol/style/Circle";
import { Fill, Stroke, Style } from "ol/style";

/** Quantile (equal-count) class count — the long-standing sequential-map default
 * and the class count the legend renders. */
export const CLASS_COUNT = 5;

/** Supported sequential colour ramps for the #4206 v3 colour-scheme control.
 * Each is a d3-scale-chromatic interpolator `t∈[0,1] → css colour`; dependency
 * already vendored (interpolateBlues was the sole prior ramp). */
export type RampName =
  "blues" | "greens" | "oranges" | "purples" | "viridis" | "cividis";

/** Ramp id → interpolator. `blues` is the default (unchanged prior behaviour). */
export const RAMPS: Record<RampName, (t: number) => string> = {
  blues: interpolateBlues,
  greens: interpolateGreens,
  oranges: interpolateOranges,
  purples: interpolatePurples,
  viridis: interpolateViridis,
  cividis: interpolateCividis,
};

/** Ramp ids in menu order (blues first = the default). */
export const RAMP_NAMES: readonly RampName[] = [
  "blues",
  "greens",
  "oranges",
  "purples",
  "viridis",
  "cividis",
];

/** The default class count / method / ramp — the exact prior behaviour, so an
 * un-configured choropleth is byte-identical to before #4206 v3. */
export const DEFAULT_CHOROPLETH_PAINT = {
  method: "quantile" as BreaksMethod,
  classCount: CLASS_COUNT,
  ramp: "blues" as RampName,
};

/** Classification + colour options for a sequential choropleth (#4206 v3). Every
 * field is optional; an omitted field falls back to {@link DEFAULT_CHOROPLETH_PAINT},
 * so existing callers that pass nothing are unaffected. */
export interface ChoroplethPaintOptions {
  readonly method?: BreaksMethod;
  readonly classCount?: number;
  readonly ramp?: RampName;
}

/** Dedicated "No data" colour: a neutral slate OUTSIDE the Blues ramp so an
 * un-valued geography never reads as "lowest value" (the honesty contract). */
export const NO_DATA_COLOR = "rgba(148, 163, 184, 0.5)";

export function withAlpha(color: string, alpha: number): string {
  if (color.startsWith("rgba(")) {
    return color;
  }
  if (color.startsWith("rgb(")) {
    return color.replace("rgb(", "rgba(").replace(")", `, ${alpha})`);
  }
  return color;
}

/** Discrete swatch colour for class `index` of `total` — a sample of the chosen
 * sequential ramp at the class midpoint, so legend swatch and map fill match.
 * `ramp` defaults to `blues` (the prior sole ramp), so existing callers are
 * unchanged. */
export function classColor(
  index: number,
  total: number,
  ramp: RampName = "blues",
): string {
  const t = total <= 1 ? 0.6 : (index + 0.5) / total;
  return (RAMPS[ramp] ?? interpolateBlues)(t);
}

export const formatMeasure = (n: number): string =>
  Math.round(n).toLocaleString("en-US");

/**
 * Build the OL style function that paints each boundary feature by its joined
 * value's quantile class (No-data slate when un-valued). `overlayResponse`
 * (a secondary dataset) adds an orange outline + widened stroke for its geoids;
 * `selectedGeoid` draws the selection outline. The standalone `ChoroplethMap`
 * uses all four args; `VectorOverlayMap`'s static base layer passes only
 * `response` + `measure`.
 */
export function paintStyle(
  response: QueryResponse,
  overlayResponse: QueryResponse | undefined,
  selectedGeoid: string | undefined,
  measure: string | undefined,
  options?: ChoroplethPaintOptions,
) {
  const method = options?.method ?? DEFAULT_CHOROPLETH_PAINT.method;
  const count = options?.classCount ?? DEFAULT_CHOROPLETH_PAINT.classCount;
  const ramp = options?.ramp ?? DEFAULT_CHOROPLETH_PAINT.ramp;
  const joined = measure
    ? valuesByGeoid(response, measure)
    : new Map<string, number>();
  const boundaries = breaksFor(method, joined.values(), count);
  const classCount = Math.max(legendClasses(boundaries).length, 1);
  const overlayMeasure = overlayResponse
    ? overlayResponse.columns.find((c) => c.key !== "geoid" && c.key !== "name")
        ?.key
    : undefined;
  const overlayJoined =
    overlayResponse && overlayMeasure
      ? valuesByGeoid(overlayResponse, overlayMeasure)
      : undefined;
  return (feature: {
    get: (key: string) => unknown;
    getGeometry?: () => { getType: () => string } | undefined;
  }) => {
    const geoid = String(feature.get("geoid") ?? "");
    const value = joined.get(geoid);
    const classIndex =
      value === undefined ? -1 : classIndexOf(value, boundaries);
    const fill =
      classIndex >= 0
        ? withAlpha(classColor(classIndex, classCount, ramp), 0.78)
        : NO_DATA_COLOR;
    const selected = geoid === selectedGeoid;
    const overlayValue = overlayJoined?.get(geoid);
    const stroke = new Stroke({
      color: selected
        ? "#111"
        : overlayValue === undefined
          ? "#334"
          : "#c2410c",
      width: selected ? 3 : overlayValue === undefined ? 1 : 3,
    });
    if (feature.getGeometry?.()?.getType() === "Point") {
      return new Style({
        image: new Circle({
          radius: selected ? 10 : 7,
          fill: new Fill({ color: fill }),
          stroke,
        }),
      });
    }
    return new Style({
      fill: new Fill({ color: fill }),
      stroke,
    });
  };
}

/**
 * Bivariate choropleth OL style (#38 Tier-3): paints each geography by the
 * (measure1, measure2) 3×3 bivariate class cell (pure math in
 * `@theodolite/geo` `bivariateByGeoid`). A geography missing EITHER measure is
 * the shared no-data colour — never a fabricated corner. No overlay stroke here
 * (both measures ARE the data; the 2nd is not an overlay dataset).
 */
export function bivariatePaintStyle(
  response: QueryResponse,
  measure1: string,
  measure2: string,
  selectedGeoid: string | undefined,
) {
  const cells = bivariateByGeoid(response, measure1, measure2);
  return (feature: {
    get: (key: string) => unknown;
    getGeometry?: () => { getType: () => string } | undefined;
  }) => {
    const geoid = String(feature.get("geoid") ?? "");
    const cell = cells.get(geoid);
    const fill = cell ? withAlpha(cell.color, 0.82) : BIVARIATE_NO_DATA_COLOR;
    const selected = geoid === selectedGeoid;
    const stroke = new Stroke({
      color: selected ? "#111" : "#334",
      width: selected ? 3 : 1,
    });
    if (feature.getGeometry?.()?.getType() === "Point") {
      return new Style({
        image: new Circle({
          radius: selected ? 10 : 7,
          fill: new Fill({ color: fill }),
          stroke,
        }),
      });
    }
    return new Style({ fill: new Fill({ color: fill }), stroke });
  };
}
