/* SPDX-License-Identifier: Apache-2.0 */
import { describe, expect, it } from "vitest";
import type { QueryResponse } from "@theodolite/core";
import { csvFromResponse } from "./csv";

const response: QueryResponse = {
  columns: [
    { key: "geoid", type: "geoid", level: "county" },
    { key: "name", type: "string" },
    { key: "total", type: "money" },
  ],
  rows: [
    { geoid: "48453", name: "Travis, TX", total: 12 },
    { geoid: "48201", name: "Harris", total: 9 },
  ],
  total: 2,
};

describe("csvFromResponse", () => {
  it("quotes cells that contain commas", () => {
    const csv = csvFromResponse(response);
    expect(csv.split("\n")[0]).toBe("geoid,name,total");
    expect(csv.split("\n")[1]).toBe('48453,"Travis, TX",12');
  });

  it("omits listed keys", () => {
    const csv = csvFromResponse(response, ["total"]);
    expect(csv.split("\n")[0]).toBe("geoid,name");
  });
});
