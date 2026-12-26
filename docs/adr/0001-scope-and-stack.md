<!-- SPDX-License-Identifier: Apache-2.0 -->
# ADR 0001 — Theodolite scope, stack, and boundaries

- **Status:** Accepted (provisional; pre-scaffold)
- **Date:** 2026-08-24

## Context
A public "map-as-lens" analytical interface was needed for a single application (elect.info). The capability — a governed, spatial, multi-visualization explorer driven by a query builder — is general. We chose to extract it into a standalone, backend-agnostic, open-source product rather than build bespoke pages inside one app.

## Decisions

1. **Standalone, backend-agnostic product** in its own repo (`siege-analytics/theodolite`), consumed by many hosts via a 4-part data-source contract. elect.info is the first host, not the owner.
2. **React + TypeScript SPA**, shipped as embeddable packages (`mount()` API + Web-Component wrapper). **Why React — and why this is decided here, not in any host:** the product is a library of embeddable analytical panels, and React's component model plus first-class fit with the intended stack (`react-querybuilder` for the query builder, deck.gl's React-first API, mature OpenLayers and ECharts React bindings) make it the lowest-integration-risk choice for a widely-embedded UI; a Web-Component wrapper covers non-React hosts. This decision is **owned by this ADR** — consuming applications (e.g. elect.info) *inherit* the framework rather than re-litigating it, and any future reconsideration happens here, not in a host epic. This also reverses any "server-rendered pages, no SPA" assumption: an embeddable, reusable product cannot be delivered as one host's server templates.
3. **Spec-driven core.** Query, panel, and dashboard are serializable JSON specs; rendering is a pure function of spec + data.
4. **OpenLayers is the endorsed main map engine; the geo stack is OSGeo.** deck.gl is reserved for 3D only. Equal-area cartography (choropleths) lives in OpenLayers because deck.gl is Web-Mercator-native.
5. **ECharts is the primary chart engine** (native polar/rose + big-data); Vega-Lite/Observable Plot as the grammar alternative; D3 as utilities + escape hatch, not the primary renderer.
6. **Semantic query contract, not raw SQL.** Preserves portability and keeps suppression/entitlement server-side.
7. **Joins and governance are server-side.** Theodolite is a query+presentation tool: it federates nothing and enforces nothing; it adapts its UI to a capabilities descriptor.
8. **License: Apache-2.0** (provisional) — permissive for wide embedding, with patent + trademark clarity for a company-originated product.

## Consequences
- Any backend implementing the contract gets the full product for free; saved analyses are portable across backends that share the vocabulary.
- The three spec schemas + four endpoints are the public API and must be versioned deliberately.
- A mock backend is required so the UI is buildable without a real data source.
- Framework choice is settled at the product level (Decision 2); host applications inherit it and do not re-open it per-epic.

## Explicitly out of scope
Federation/query engine, ETL/warehouse, authorization system, desktop-GIS replacement.
