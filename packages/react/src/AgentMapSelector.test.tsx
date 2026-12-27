// @vitest-environment jsdom
/* SPDX-License-Identifier: Apache-2.0 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { AgentMapSelectorSpec } from "@theodolite/core";
import { AgentMapSelector } from "./AgentMapSelector";

afterEach(cleanup);

const selector: AgentMapSelectorSpec = {
  label: "Measure",
  defaultOptionId: "r",
  options: [
    { id: "r", label: "Receipts", map: { datasetId: "receipts" } },
    { id: "d", label: "Donors", map: { datasetId: "donors" } },
  ],
};

describe("AgentMapSelector", () => {
  it("renders the author label and one <option> per curated choice", () => {
    render(
      <AgentMapSelector
        selector={selector}
        selectedOptionId="r"
        onSelect={() => {}}
      />,
    );
    expect(screen.getByText("Measure")).toBeDefined();
    const select = screen.getByRole("combobox") as HTMLSelectElement;
    expect(Array.from(select.options).map((option) => option.value)).toEqual([
      "r",
      "d",
    ]);
    expect(
      Array.from(select.options).map((option) => option.textContent),
    ).toEqual(["Receipts", "Donors"]);
    // The controlled value reflects the host-supplied selected id.
    expect(select.value).toBe("r");
  });

  it("falls back to a default 'View' label when the spec omits one", () => {
    const noLabel: AgentMapSelectorSpec = { options: selector.options };
    render(
      <AgentMapSelector
        selector={noLabel}
        selectedOptionId="r"
        onSelect={() => {}}
      />,
    );
    expect(screen.getByText("View")).toBeDefined();
  });

  it("reports the chosen option id on change", () => {
    const onSelect = vi.fn();
    render(
      <AgentMapSelector
        selector={selector}
        selectedOptionId="r"
        onSelect={onSelect}
      />,
    );
    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: "d" },
    });
    expect(onSelect).toHaveBeenCalledWith("d");
  });
});
