// @vitest-environment jsdom
/* SPDX-License-Identifier: Apache-2.0 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import type { LayerSpec, MapViewSpec } from "@theodolite/core";
import { MapExportControl } from "./MapExportControl";
import * as mapExport from "./mapExport";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const mapView: MapViewSpec = { basemap: "osm", zoom: 7 };
const layers: LayerSpec[] = [
  {
    id: "pin",
    label: "Store",
    kind: "point",
    geojson: { type: "Point", coordinates: [0, 0] },
  },
];

function containerRef() {
  const ref = createRef<HTMLElement>();
  const div = document.createElement("div");
  (ref as { current: HTMLElement }).current = div;
  return ref;
}

describe("MapExportControl", () => {
  it("shows PNG + GeoJSON always and the share button only with a shareable view", () => {
    const { rerender } = render(
      <MapExportControl mapContainerRef={containerRef()} layers={layers} />,
    );
    expect(screen.getByText("Download PNG")).toBeDefined();
    expect(screen.getByText("Download PDF")).toBeDefined();
    expect(screen.getByText("Download GeoJSON")).toBeDefined();
    expect(screen.queryByText("Copy share link")).toBeNull();

    rerender(
      <MapExportControl
        mapContainerRef={containerRef()}
        layers={layers}
        mapView={mapView}
        shareBaseUrl="https://pages.example/r"
      />,
    );
    expect(screen.getByText("Copy share link")).toBeDefined();
  });

  it("disables GeoJSON when there is no map data", () => {
    render(<MapExportControl mapContainerRef={containerRef()} />);
    expect(
      (screen.getByText("Download GeoJSON") as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("downloads GeoJSON built from the host data on click", () => {
    const spy = vi
      .spyOn(mapExport, "downloadText")
      .mockImplementation(() => {});
    render(
      <MapExportControl mapContainerRef={containerRef()} layers={layers} />,
    );
    fireEvent.click(screen.getByText("Download GeoJSON"));
    expect(spy).toHaveBeenCalledTimes(1);
    const [text, filename, mime] = spy.mock.calls[0]!;
    expect(filename).toBe("map.geojson");
    expect(mime).toBe("application/geo+json");
    expect(JSON.parse(text).features[0].properties.theodoliteLayerId).toBe(
      "pin",
    );
  });

  it("downloads a PNG from the container ref on click", () => {
    const spy = vi
      .spyOn(mapExport, "downloadMapPng")
      .mockImplementation(() => {});
    const ref = containerRef();
    render(
      <MapExportControl
        mapContainerRef={ref}
        layers={layers}
        filenameBase="market"
      />,
    );
    fireEvent.click(screen.getByText("Download PNG"));
    expect(spy).toHaveBeenCalledWith(ref.current, "market.png");
  });

  it("downloads a PDF from the container ref on click", () => {
    const spy = vi
      .spyOn(mapExport, "downloadMapPdf")
      .mockImplementation(() => {});
    const ref = containerRef();
    render(
      <MapExportControl
        mapContainerRef={ref}
        layers={layers}
        filenameBase="market"
      />,
    );
    fireEvent.click(screen.getByText("Download PDF"));
    expect(spy).toHaveBeenCalledWith(ref.current, "market.pdf");
  });

  it("reports an error when the map is not ready for PNG export", () => {
    const onError = vi.fn();
    const ref = createRef<HTMLElement>(); // .current stays null
    render(
      <MapExportControl
        mapContainerRef={ref}
        layers={layers}
        onError={onError}
      />,
    );
    fireEvent.click(screen.getByText("Download PNG"));
    expect(onError).toHaveBeenCalledWith("The map is not ready to export yet.");
  });

  it("surfaces a tainted-canvas (PNG) error through onError", () => {
    vi.spyOn(mapExport, "downloadMapPng").mockImplementation(() => {
      throw new Error("SecurityError: tainted canvas");
    });
    const onError = vi.fn();
    render(
      <MapExportControl
        mapContainerRef={containerRef()}
        layers={layers}
        onError={onError}
      />,
    );
    fireEvent.click(screen.getByText("Download PNG"));
    expect(onError).toHaveBeenCalledWith("SecurityError: tainted canvas");
  });

  it("builds a share link, reports it, and copies to the clipboard", () => {
    const build = vi
      .spyOn(mapExport, "buildMapShareLink")
      .mockReturnValue("https://pages.example/r?mapView=TOKEN");
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const onShareLink = vi.fn();
    render(
      <MapExportControl
        mapContainerRef={containerRef()}
        layers={layers}
        mapView={mapView}
        shareBaseUrl="https://pages.example/r"
        onShareLink={onShareLink}
      />,
    );
    fireEvent.click(screen.getByText("Copy share link"));
    expect(build).toHaveBeenCalledWith("https://pages.example/r", mapView);
    expect(onShareLink).toHaveBeenCalledWith(
      "https://pages.example/r?mapView=TOKEN",
    );
    expect(writeText).toHaveBeenCalledWith(
      "https://pages.example/r?mapView=TOKEN",
    );
  });
});
