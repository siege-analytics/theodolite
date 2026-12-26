// @vitest-environment jsdom
/* SPDX-License-Identifier: Apache-2.0 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { PanelSpec } from "@theodolite/core";
import { PanelTile } from "./PanelTile";

afterEach(cleanup);

const panel: PanelSpec = {
  id: "table",
  title: "Table",
  kind: "table",
  datasetId: "acs",
};

function renderTile(responseError: string | undefined) {
  const noop = () => {};
  render(
    <PanelTile
      panel={panel}
      datasets={[
        { id: "primary", title: "Workbench query" },
        { id: "acs", title: "ACS only" },
      ]}
      response={undefined}
      responseError={responseError}
      overlayResponse={undefined}
      overlayTitle={undefined}
      features={undefined}
      projectionCode="EPSG:5070"
      selectedGeoid={undefined}
      onSelect={noop}
      onPatch={noop}
      onClearOverlay={noop}
      onRemove={noop}
      canRemove={false}
    />,
  );
}

describe("PanelTile rejected dataset (#13)", () => {
  it("shows an error state naming the panel's dataset when its response was rejected", () => {
    renderTile("DataSourceClient.query(): response's `total` is not a number");
    expect(screen.getByRole("alert").textContent).toBe(
      "Could not load ACS only.",
    );
  });

  it("shows no error state while the dataset is simply still loading", () => {
    renderTile(undefined);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("names a rejected overlay on a map panel", () => {
    const noop = () => {};
    render(
      <PanelTile
        panel={{
          id: "map",
          title: "Choropleth",
          kind: "map",
          datasetId: "primary",
          overlayDatasetId: "acs",
        }}
        datasets={[
          { id: "primary", title: "Workbench query" },
          { id: "acs", title: "ACS only" },
        ]}
        response={undefined}
        overlayResponse={undefined}
        overlayError="DataSourceClient.query(): rejected"
        overlayTitle="ACS only"
        features={undefined}
        projectionCode="EPSG:5070"
        selectedGeoid={undefined}
        onSelect={noop}
        onPatch={noop}
        onClearOverlay={noop}
        onRemove={noop}
        canRemove={false}
      />,
    );
    expect(screen.getByRole("status").textContent).toBe(
      "Could not load overlay ACS only.",
    );
    // The primary dataset itself was not rejected.
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
