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

The element reads its attributes once, when it's connected to the
document, and unmounts when it's removed. Changing `dashboard-spec` (or
any other attribute) on an element that's already connected has no effect.
Set the attributes before inserting the element, or remove it and insert
a fresh one:

```ts
const dashboard = document.createElement("theodolite-dashboard");
dashboard.setAttribute("data-source-url", "https://data-source.example/api");
dashboard.setAttribute("dashboard-spec", JSON.stringify(spec));
document.getElementById("host")!.append(dashboard); // mounts here
```

If another script already claimed the `theodolite-dashboard` tag,
registration fails with a console error and the rest of the bundle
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
   This is how the custom element, which only has a `data-source-url`
   attribute, gets an adapter. Pass `undefined` to restore the plain
   contract client.

Each element and each `mount()` call resolves its client once, when it
mounts, so the factory must be set **before** the element connects.
Importing the bundle registers `<theodolite-dashboard>`, and that
immediately mounts any element already in the page's markup, using the
plain client. Don't put the element in the markup when you need an
adapter. Set the factory first, then create the element in script:

```ts
import { setDataSourceClientFactory } from "@theodolite/embed";

setDataSourceClientFactory((dataSourceUrl, authToken) =>
  createMyAdapter(dataSourceUrl, authToken),
);

// Create and connect the element only after the factory is set.
const dashboard = document.createElement("theodolite-dashboard");
dashboard.setAttribute("data-source-url", "https://data-source.example/api");
document.getElementById("host")!.append(dashboard);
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

`QueryWorkbench` restores a spec only in part, whether it arrives through
`initialSpec`, the `dashboard-spec` attribute or "load spec". The
workbench always runs its own two datasets:

- `primary`, built from the whole registry;
- `acs`, built from the registry's `acs.*` fields, when there are any.

From a loaded spec it takes:

- the panels and their layout;
- the first dataset's geography level and vintage, and its `limit` if the
  spec sets one. Without a `limit`, the workbench keeps the limit it
  already had.
- the `where` group of the datasets whose ids are `primary` and `acs`.
- three dashboard filters: `geography.vintage`, `geoid` and
  `contributions.amount`. They come back with fixed operators (`=`, `=`
  and `>=`), so a saved `contributions.amount <= 100` becomes
  `contributions.amount >= 100`.

It does **not** keep:

- each dataset's `select` list. The workbench rebuilds the selects, and
  their aliases, from the backend's registry. Against the mock backend,
  the example's single `total` select comes back as the registry's fields
  under registry-derived aliases.
- datasets with any other id. Their `where` group is dropped, and panels
  that reference them get no data.
- other dashboard filter fields.

The example above uses the ids `primary` and `acs` for this reason.

In a `DashboardSpec`, `sankey` and `timeline` panels don't draw from their
dataset yet:

- A sankey panel always renders with empty nodes and links.
- A dashboard timeline panel receives no temporal data, so it renders no
  chart.

Timelines work as [Agent page](#react-components) facets (`AgentFacetSpec`
with `kind: "timeline"` and a `temporalRef`), which use the contract's
temporal-window path instead.

## Playground

`pnpm dev` serves the playground. It covers named datasets, a choropleth
with an OSM basemap, the chart and table panels, the 12-column layout,
dashboard filters, copy and load of the spec, URL-hash persistence, and
CSV and GeoJSON export. It also has an Agent page demo. `/embed.html` hosts
the custom element against the same origin.
