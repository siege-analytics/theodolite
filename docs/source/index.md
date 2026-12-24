<!-- SPDX-License-Identifier: Apache-2.0 -->

# Theodolite

```{raw} html
<div class="theodolite-hero">
  <img src="_static/brand/theodolite-lockup-light.svg" alt="Theodolite by Siege Analytics" width="560">
  <p class="eyebrow">Embeddable geo-analytical dashboard &amp; query builder</p>
</div>
```

Theodolite is an embeddable dashboard and query builder with a first-class
OSGeo map stack. A query builder drives composable panels (choropleth maps,
charts, tables and top-N lists), and the whole dashboard is a serializable
JSON spec that can be saved, shared and exported. Point it at any backend
that implements the small, read-only
[data-source contract](contract.md), and mount it into any host page.

> A theodolite is a surveying instrument for measuring angles across a
> landscape. This one measures everything else across one.

## Why

Every civic or analytical dataset eventually wants the same thing: a
governed, spatial, multi-visualization explorer over data that changes
across geography and time. Theodolite packages that capability once,
backend-agnostic and embeddable, so a host application doesn't have to build
bespoke pages for it.

- **Spec-driven.** Queries, panels and dashboards are JSON documents;
  rendering is a function of spec plus data.
- **Backend-agnostic.** Theodolite knows the contract, not your domain.
- **Governance stays on the server.** The backend enforces suppression and
  entitlement; Theodolite reads a capabilities descriptor and adapts its UI.
- **OSGeo-first.** OpenLayers and proj4 for equal-area cartography; ECharts
  for statistical charts.

## Used by

- [Storeminder](https://storeminder.ai) uses Theodolite.

```{toctree}
:maxdepth: 2
:caption: Getting started

overview
installation
usage
```

```{toctree}
:maxdepth: 2
:caption: Reference

contract
reference
```

```{toctree}
:maxdepth: 2
:caption: Project

architecture
adr
development
contributing
brand
```

```{raw} html
<div class="siege-footer">
  <img src="_static/brand/siege-mark-fallback.svg" alt="">
  A <a href="https://siegeanalytics.com">Siege Analytics</a> project &middot; Apache-2.0
</div>
```
