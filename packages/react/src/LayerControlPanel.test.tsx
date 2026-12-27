// @vitest-environment jsdom
/* SPDX-License-Identifier: Apache-2.0 */
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { BasemapOption, CatchmentOption } from "@theodolite/core";
import type { OverlayLegendRow } from "@theodolite/geo";

import { LayerControlPanel } from "./LayerControlPanel";

afterEach(cleanup);

const BASES: BasemapOption[] = [
  { label: "Streets", basemap: { kind: "vector-style", styleUrl: "/s.json" } },
  { label: "Dark", basemap: { kind: "vector-style", styleUrl: "/d.json" } },
];
const CATCH: CatchmentOption[] = [
  { label: "Fronting arterial", layerId: "catchment" },
  { label: "Point radius (1 mi)", layerId: "catchment_radius" },
];
const LEGEND: OverlayLegendRow[] = [
  {
    id: "catchment",
    label: "Trade area",
    kind: "polygon",
    swatch: "#0e9f6e",
    state: "ready",
  },
  {
    id: "pin",
    label: "Your store",
    kind: "point",
    swatch: "#0e9f6e",
    state: "ready",
  },
];
const VIS = new Map([
  ["catchment", true],
  ["pin", true],
]);

function renderPanel(overrides: Record<string, unknown> = {}) {
  const props = Object.assign(
    {
      baseOptions: BASES,
      baseIdx: 0,
      onBaseChange: () => {},
      catchOptions: CATCH,
      catchIdx: 0,
      onCatchChange: () => {},
      legend: LEGEND,
      visibility: VIS,
      onToggle: () => {},
    },
    overrides,
  );
  return render(
    <LayerControlPanel
      {...(props as ComponentProps<typeof LayerControlPanel>)}
    />,
  );
}

describe("LayerControlPanel (#59-F)", () => {
  it("groups the base switcher, catchment switcher, and legend in ONE titled panel", () => {
    const { container } = renderPanel();
    const panel = container.querySelector(".layer-control-panel");
    expect(panel).toBeTruthy();
    // the title + BOTH switchers + the legend all live INSIDE the one panel
    expect(
      panel!.querySelector(".layer-control-panel-title")?.textContent,
    ).toBe("Layers");
    expect(panel!.querySelector(".basemap-switcher")).toBeTruthy();
    expect(panel!.querySelector(".catchment-switcher")).toBeTruthy();
    expect(panel!.querySelector(".overlay-legend")).toBeTruthy();
    // option labels are the ones we fed
    expect(screen.getByText("Streets")).toBeTruthy();
    expect(screen.getByText("Dark")).toBeTruthy();
    expect(screen.getByText("Fronting arterial")).toBeTruthy();
  });

  it("renders a switcher only when it has >= 2 options", () => {
    // one base option, one catchment option → neither switcher, legend still shows
    const { container } = renderPanel({
      baseOptions: [BASES[0]!],
      catchOptions: [CATCH[0]!],
    });
    expect(container.querySelector(".basemap-switcher")).toBeNull();
    expect(container.querySelector(".catchment-switcher")).toBeNull();
    expect(container.querySelector(".overlay-legend")).toBeTruthy();
  });

  it("fires onBaseChange / onCatchChange with the selected index", () => {
    const onBaseChange = vi.fn();
    const onCatchChange = vi.fn();
    const { container } = renderPanel({ onBaseChange, onCatchChange });
    const selects = container.querySelectorAll("select");
    fireEvent.change(selects[0]!, { target: { value: "1" } }); // base → Dark
    fireEvent.change(selects[1]!, { target: { value: "1" } }); // catchment → ring
    expect(onBaseChange).toHaveBeenCalledWith(1);
    expect(onCatchChange).toHaveBeenCalledWith(1);
  });
});
