// @vitest-environment jsdom
/* SPDX-License-Identifier: Apache-2.0 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { OverlayLegendRow } from "@theodolite/geo";
import { OverlayLegend } from "./OverlayLegend";

afterEach(cleanup);

const rows: OverlayLegendRow[] = [
  {
    id: "pin",
    label: "Store",
    kind: "point",
    swatch: "#1d4ed8",
    state: "ready",
  },
  {
    id: "catchment",
    label: "Trade area",
    kind: "polygon",
    swatch: "rgba(29,78,216,0.15)",
    state: "empty",
    note: "no trade area derived yet",
  },
  {
    id: "footprint",
    label: "Building",
    kind: "polygon",
    swatch: "#999",
    state: "failed",
    note: "could not be drawn",
  },
];

function visibilityOf(entries: [string, boolean][]): Map<string, boolean> {
  return new Map(entries);
}

describe("OverlayLegend", () => {
  it("renders one toggle row per layer, with labels", () => {
    render(
      <OverlayLegend
        rows={rows}
        visibility={visibilityOf([
          ["pin", true],
          ["catchment", true],
          ["footprint", true],
        ])}
        onToggle={() => {}}
      />,
    );
    expect(screen.getAllByRole("button")).toHaveLength(3);
    expect(screen.getByText("Store")).toBeTruthy();
    expect(screen.getByText("Trade area")).toBeTruthy();
  });

  // Tamper: an empty layer's honest note must be visible, not dropped.
  it("shows an empty layer's emptyNote", () => {
    render(
      <OverlayLegend
        rows={rows}
        visibility={visibilityOf([["catchment", true]])}
        onToggle={() => {}}
      />,
    );
    expect(screen.getByText(/no trade area derived yet/)).toBeTruthy();
  });

  // Tamper: a failed layer is marked and its toggle is inert.
  it("disables the toggle for a failed layer and shows its note", () => {
    render(
      <OverlayLegend
        rows={rows}
        visibility={visibilityOf([["footprint", true]])}
        onToggle={() => {}}
      />,
    );
    expect(screen.getByText(/could not be drawn/)).toBeTruthy();
    const footprintBtn = screen
      .getByText("Building")
      .closest("button") as HTMLButtonElement;
    expect(footprintBtn.disabled).toBe(true);
  });

  // Tamper: clicking a toggle must call onToggle with that layer's id.
  it("calls onToggle with the layer id on click", () => {
    const onToggle = vi.fn();
    render(
      <OverlayLegend
        rows={rows}
        visibility={visibilityOf([["pin", true]])}
        onToggle={onToggle}
      />,
    );
    const pinBtn = screen.getByText("Store").closest("button")!;
    fireEvent.click(pinBtn);
    expect(onToggle).toHaveBeenCalledWith("pin");
  });

  // Tamper: visibility=false must be reflected in aria-pressed so the control
  // is honest about current state (and dimmed swatch).
  it("reflects hidden state via aria-pressed=false", () => {
    render(
      <OverlayLegend
        rows={[rows[0] as OverlayLegendRow]}
        visibility={visibilityOf([["pin", false]])}
        onToggle={() => {}}
      />,
    );
    const pinBtn = screen.getByText("Store").closest("button")!;
    expect(pinBtn.getAttribute("aria-pressed")).toBe("false");
  });
});
