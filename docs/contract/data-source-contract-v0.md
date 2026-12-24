<!-- SPDX-License-Identifier: Apache-2.0 -->
# Theodolite Data-Source Contract — v0 (draft)

A backend powers Theodolite by implementing **four** read-only capabilities over HTTP/JSON. This is the whole integration surface: implement it and Theodolite works against you unchanged. Governance (suppression, entitlement) is enforced **inside** these endpoints — Theodolite trusts what it receives.

Base path is backend-defined (e.g. `/theodolite/v0`). All responses `application/json` unless noted. Auth is a bearer token passed through by the embed host; the backend maps it to an entitlement level.

---

## 1. Field / metric registry — `GET /registry`

Returns the catalog Theodolite renders its builder and panels from.

```json
{
  "vocabularyVersion": "civic-ontology/1.x",
  "fields": [
    {
      "id": "contributions.amount",
      "label": "Contribution amount",
      "type": "money",
      "unit": "USD",
      "aggregations": ["sum", "mean", "count"],
      "levels": ["state", "county", "tract", "place", "cd"],
      "vintages": ["2018", "2020", "2022", "2024"],
      "temporal": "cycle",
      "suppressionClass": "bucketed",
      "provenance": "FEC",
      "description": "Itemized contribution amount, aggregated to the selected level."
    },
    {
      "id": "acs.median_household_income",
      "label": "Median household income",
      "type": "money",
      "unit": "USD",
      "aggregations": ["value"],
      "levels": ["state", "county", "tract"],
      "vintages": ["2019", "2022"],
      "temporal": "vintage",
      "suppressionClass": "public",
      "provenance": "Census ACS"
    }
  ],
  "dimensions": [
    { "id": "party", "label": "Party", "values": ["DEM", "REP", "OTH"] },
    { "id": "office", "label": "Office", "values": ["H", "S", "P"] }
  ]
}
```

- `suppressionClass`: `public` (always visible) · `bucketed` (returned as ranges/k-suppressed bins below entitlement) · `restricted` (only with entitlement; otherwise omitted from the registry entirely).
- `levels` / `vintages` drive the geography selector and the time/aperture control.
- `temporal`: `cycle` | `vintage` | `none` — how the field versions over time.

## 2. Semantic query API — `POST /query`

Consumes a **query spec** (produced by react-querybuilder + Theodolite's selectors), returns aggregated rows. **No raw SQL.**

Request:
```json
{
  "select": [
    { "field": "contributions.amount", "agg": "sum", "as": "total" },
    { "field": "acs.median_household_income", "agg": "value", "as": "mhi" }
  ],
  "where": {
    "combinator": "and",
    "rules": [
      { "field": "party", "operator": "=", "value": "DEM" },
      { "field": "office", "operator": "in", "value": ["H", "S"] }
    ]
  },
  "geography": { "level": "county", "vintage": "2024", "extent": ["48"] },
  "grain": ["geoid"],
  "limit": 5000
}
```

Response:
```json
{
  "columns": [
    { "key": "geoid", "type": "geoid", "level": "county" },
    { "key": "total", "type": "money", "suppressed": false },
    { "key": "mhi", "type": "money", "suppressed": false }
  ],
  "rows": [
    { "geoid": "48453", "total": 1284500, "mhi": 78310 },
    { "geoid": "48491", "total": 402118, "mhi": 96044 }
  ],
  "total": 2,
  "suppression": { "applied": true, "rule": "k>=10", "affectedRows": 3 }
}
```

- `total` (required, number) is the number of result rows the query matched before `limit` was applied; it may exceed `rows.length`.

- The backend **applies suppression/entitlement here**. A cell the caller can't see is returned bucketed (`{"total":"[100000,250000)"}`) or `null` with `suppressed:true`, never as a raw value.
- `grain: ["geoid"]` is the map/choropleth path; other grains (`["party"]`, `["cycle"]`) feed chart panels.

## 3. Geometry / tile API

Geometry is served **separately** from values; Theodolite joins them client-side on `geoid`.

- **Vector tiles:** `GET /tiles/{level}/{vintage}/{z}/{x}/{y}.mvt` — MVT (e.g. from PostGIS `ST_AsMVT`). Feature `id` = `geoid`. Geometry only, no measures.
- **Features (GIS export / small sets):** `GET /features/{level}/{vintage}?extent=...&geometry=seat-box|point|boundary` — **OGC API Features** GeoJSON. Also the "Open in GIS" payload.
  - `seat-box` / `point` may be host-local approximations.
  - `boundary` is Census (or equivalent) polygon geometry from a live API, not a file in the app.
- Tiles must be cache-keyed by `(level, vintage, z, x, y)` so boundary *vintages* (a district that changed between cycles) don't collide.

## 4. Capabilities descriptor — `GET /capabilities`

Lets one Theodolite build adapt to any backend and entitlement.

```json
{
  "entitlement": "public",
  "suppression": { "kThreshold": 10, "buckets": "geometric" },
  "restrictedSurfacesExist": true,
  "projections": { "equalArea": "EPSG:5070", "webMercator": "EPSG:3857", "default": "EPSG:5070" },
  "levels": ["state", "county", "tract", "place", "cd"],
  "vintages": ["2018", "2020", "2022", "2024"],
  "geometryKinds": ["seat-box", "point", "boundary"],
  "export": { "formats": ["csv", "xlsx", "geojson", "png", "pdf"], "restrictedFieldsExportable": false }
}
```

Theodolite uses this to: pick the default projection, hide/soft-render suppressed fields, gate export buttons, and populate level/vintage controls.

A backend MAY return the canonical object either bare or enveloped under a top-level `capabilities` key alongside backend-specific fields. A backend MAY also advertise per-layer, origin-absolute vector tile templates at `tiles.boundary_layers[level].tile_url`, using `{z}/{x}/{y}` placeholders; once capabilities have resolved, the reference client prefers these over the generic `/tiles/...` route. A `tiles` object without a valid `boundary_layers` map is an error.

---

## Notes for implementers
- All four endpoints are **read-only**. Theodolite issues no writes.
- Suppression and entitlement are **never** the client's responsibility — enforce them in §2/§1 and describe them in §4.
- The reference `DataSourceClient` validates every `/registry`, `/query`, `/capabilities` and temporal-window response before trusting it, and rejects a malformed one with a named error. In particular, every registry field must carry a `suppressionClass` of `public`, `bucketed` or `restricted`; a missing or unrecognized value is an error, never treated as `public`.
- A rejected `/query` or temporal-window response affects only the panel that requested it: `QueryWorkbench` and `AgentPage` show an error state on that panel and keep rendering the other panels in the same load.
- The **vocabulary** (`field.id` names + `levels`) should follow a shared ontology so a dashboard spec saved against one backend can be opened against another that shares the vocabulary.
- A **mock backend** implementing this contract with fixtures ships in `mock-backend/` so the UI is fully buildable and testable with no real data source.
- This is **v0/draft** — the three spec schemas (query, panel, dashboard) and these endpoints are the product's public API; version them deliberately.
