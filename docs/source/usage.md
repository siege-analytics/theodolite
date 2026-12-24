<!-- SPDX-License-Identifier: Apache-2.0 -->

# Usage

There are three ways to put Theodolite on a page. The custom element is
the simplest. `mount()` gives a script more control. The React components
fit React hosts that bundle the workspace packages themselves.

## The `<theodolite-dashboard>` custom element

Importing `@theodolite/embed` (or loading the prebuilt `theodolite-embed.js`)
registers the element.

| Attribute | Required | Meaning |
|---|---|---|
| `data-source-url` | yes | Mount point of a backend implementing the [data-source contract](contract.md). Without it the element renders nothing. |
| `dashboard-spec` | no | JSON for either a `DashboardSpec` (renders the editable `QueryWorkbench`) or an `AgentPageSpec` (renders the read-only `AgentPage`). A `DashboardSpec` needs at least one dataset and one panel. Malformed JSON, or JSON matching neither shape, falls back to a blank workbench. |
| `auth-token` | no | Passed to the client as a bearer token. The backend maps it to an entitlement level. |

```html
<script type="module" src="/static/theodolite-embed.js"></script>

<theodolite-dashboard
  data-source-url="https://data-source.example/api"
></theodolite-dashboard>
```

To open a saved dashboard, set `dashboard-spec` to its JSON, for example
the spec [below](#a-dashboard-spec).

The element mounts when it's connected to the document and unmounts when
it's removed. If another script already claimed the `theodolite-dashboard`
tag, registration fails with a console error and the rest of the bundle
(including `mount()`) keeps working.

## `mount()`

```ts
import { mount } from "@theodolite/embed";

const unmount = mount(document.getElementById("dashboard")!, {
  dataSourceUrl: "https://data-source.example/api",
  authToken: undefined,
  dashboardSpec: undefined, // or a DashboardSpec
  agentPageSpec: undefined, // or an AgentPageSpec; wins over dashboardSpec
});

// later
unmount();
```

`mount()` returns a function that unmounts the React root. It throws if
you pass neither `client` nor `dataSourceUrl`.

## Backends that don't speak the contract verbatim

The default client is `DataSourceClient` from `@theodolite/core`. A host
whose API has a different shape supplies an adapter that implements
`DataSourceClientLike` (`registry()`, `capabilities()`, `query()`,
`tileUrl()`, `features()`, `temporalWindow()`). There are three ways to
inject one, in order of precedence:

1. `mount(el, { client })` uses a ready client as-is.
2. `mount(el, { dataSourceUrl, createClient })` sets a per-call factory.
3. `setDataSourceClientFactory(factory)` sets the module-level default.
   It's the only option for the custom element, which only has a
   `data-source-url` attribute. Pass `undefined` to restore the plain
   contract client.

```ts
import { setDataSourceClientFactory } from "@theodolite/embed";

setDataSourceClientFactory((dataSourceUrl, authToken) =>
  createMyAdapter(dataSourceUrl, authToken),
);
```

## React components

```tsx
import { DataSourceClient } from "@theodolite/core";
import { AgentPage, QueryWorkbench } from "@theodolite/react";

const client = new DataSourceClient("https://data-source.example/api", {
  authToken: undefined,
});

<QueryWorkbench client={client} initialSpec={spec} onSpecChange={save} />;
<AgentPage client={client} spec={agentPageSpec} />;
```

## A dashboard spec

A `DashboardSpec` names its datasets (each one a semantic `QuerySpec`) and
the panels drawn from them. This one validates with `dashboardFromUnknown`
against the mock backend's fixture registry:

```json
{
  "id": "county-giving",
  "title": "County giving vs. income",
  "datasets": [
    {
      "id": "primary",
      "title": "Contributions",
      "query": {
        "select": [
          { "field": "contributions.amount", "agg": "sum", "as": "total" }
        ],
        "geography": { "level": "county", "vintage": "2024" },
        "grain": ["geoid"],
        "limit": 50
      }
    },
    {
      "id": "acs",
      "title": "Median household income",
      "query": {
        "select": [
          { "field": "acs.median_household_income", "agg": "value", "as": "mhi" }
        ],
        "geography": { "level": "county", "vintage": "2024" },
        "grain": ["geoid"]
      }
    }
  ],
  "panels": [
    {
      "id": "map",
      "title": "Total by county",
      "kind": "map",
      "datasetId": "primary",
      "overlayDatasetId": "acs",
      "mapView": { "basemap": "osm" },
      "layout": { "x": 0, "y": 0, "w": 6, "h": 6 }
    },
    {
      "id": "table",
      "title": "Rows",
      "kind": "table",
      "datasetId": "primary",
      "layout": { "x": 0, "y": 6, "w": 12, "h": 6 }
    }
  ]
}
```

A map panel's `overlayDatasetId` joins a second dataset onto the map by
GEOID; the workbench derives the dashboard's dataset relations from it.
Panel `kind` is one of `table`, `map`, `chart` (bar), `line`, `rose`,
`scatter`, `sankey`, `topN` or `timeline`. The full shapes are in the
[`@theodolite/core` API reference](reference.md).

## Playground

`pnpm dev` serves the playground. It covers named datasets, a choropleth
with an OSM basemap, the chart and table panels, the 12-column layout,
dashboard filters, copy and load of the spec, URL-hash persistence, and
CSV and GeoJSON export. It also has an Agent page demo. `/embed.html` hosts
the custom element against the same origin.
