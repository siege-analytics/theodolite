<!-- SPDX-License-Identifier: Apache-2.0 -->
# Hostile architecture review — 2026-12-26

Tracking issue: [#40](https://github.com/siege-analytics/theodolite/issues/40).

Reviewer: StoreMinder Theodolite hardening spoke under Hub 15.
Standard: production-infra bar (mirror of the siege_utilities 9.0 hostile review),
because theodolite is now a **load-bearing** resource for StoreMinder, not a
hobby. Adversarial by design — a review that finds "nothing" on this codebase
would be suspect.

Scope (commit `9a6c406`, develop): package/module boundaries
(core/query/geo/charts/react/embed), the OpenLayers map layer, the
query-builder, the dashboard-spec trust model, the public embed API surface +
vendoring/versioning contract, the test architecture, and CI robustness.

Severity: HIGH (load-bearing correctness/security), MED (real defect or contract
gap with a plausible victim), LOW (hardening / DX / latent).

## Summary verdict

Clean **acyclic package graph** and a consistent, well-tested untrusted-input
DEGRADE contract. But the security-relevant centre — the untrusted-JSON
validators that defend the embed trust boundary — has a **systemic drift risk**
(A1), of which issue #31 was the serious instance. Several embed-API/vendoring
contracts that matter *because* StoreMinder vendors the embed are undocumented or
structurally fragile (A2–A4, A7–A9), and the core OL rendering path has
effectively **no automated coverage** (A6).

---

## A1 — HIGH / systemic — Untrusted-JSON validators drift from the spec types

`packages/query/src/spec.ts` (`panelSpecFromUnknown`, `dashboardFromUnknown`) and
`agentPage.ts` are **hand-maintained mirrors** of the `packages/core/src/specs.ts`
types, with no structural coupling and **no test that fails on drift**. Any field
added to a spec type is silently dropped on the untrusted (embed) path until a
human wires it.

- Serious instance — issue #31 (`"layers"` panel unreachable). **Fixed:** PR #39.
- Live lesser instance — `mapView.zoom`/`minZoom`/`maxZoom` dropped (consumed by
  `ChoroplethMap`). **Fixed + guard added:** PR #46 (issue #41).
- Not a bug: `relations` is also dropped but self-heals (`QueryWorkbench.tsx:455`
  re-derives it from `overlayDatasetId`).

**Resolution (#41 / PR #46):** a drift guard —
`satisfies Record<keyof PanelSpec, true>` and `Record<keyof MapViewSpec, true>`
key lists whose compile-time check breaks when a field is added/removed, paired
with round-trip tests asserting every field survives `dashboardFromUnknown`.
Adding a spec field without wiring its validator now fails typecheck and then the
round-trip test. This closes the whole #31 *class*, not just the instance.

## A2 — MED / embed API — Custom elements ignore post-mount attribute changes

`packages/embed/src/element.ts` reads `dashboard-spec` / `data-source-url` /
`auth-token` / `overlay-spec` only in `connectedCallback`; there is no
`observedAttributes` / `attributeChangedCallback`, so the element is effectively
immutable after first connect. A host that swaps `dashboard-spec` on re-render
sees stale content with no error. Undocumented. Issue: part of #40.

## A3 — MED / trust model — Auth token lives in a DOM attribute — ISSUE #42

`element.ts:95` reads the bearer `auth-token` from a reflected DOM attribute.
Tokens in attributes are readable by any page script/extension and serialize into
HTML snapshots.

**Trace result (2026-12-26): NO live victim.** Every shipped vendored StoreMinder
surface was traced — `theodolite_market_map.html` (#4206) and `theodolite_poc.html`
set only `data-source-url` + `dashboard-spec` (no `auth-token`); the portal
trade-area uses the backend-less `<theodolite-vector-overlay>`; and the
`/theodolite/v0` adapter (`app/intelligence/theodolite/views.py`) is intentionally
unauthenticated (public ACS, no PII; bearer→entitlement is future work). So the
capability is unused on shipped surfaces. Severity stays **MED hardening** (same
honest pattern as #31) — fix the capability so a future consumer can't foot-gun,
not an active-exposure fix.

## A4 — MED / embed API — Module-global mutable client factory — ISSUE #43

`mount.tsx:47,55` — `defaultClientFactory` is a module singleton; the
custom-element path never injects a per-element client/factory, so multiple
embeds pointed at different backends collide on one global.

## A5 — MED / correctness (map) — `ensureEqualArea` does not ensure equal area — ISSUE #44

`packages/geo/src/proj.ts` registers only EPSG:5070 and returns the input `code`
unchanged. An untrusted `projectionCode` OL doesn't know → silent fallback to Web
Mercator (not equal-area), distorting area with no signal. Minimum fix:
fail-loud/warn on an unknown code instead of silently distorting.

## A6 — MED / test architecture — OL rendering path has ~no coverage — ISSUE #45

No test mounts `ChoroplethMap` / `VectorOverlayMap` (jsdom can't mount OL), so
`vectorLayerFor`, projection resolution, fit-to-extent, style mapping and teardown
are unverified by CI — which is why the zero-height blank-map bug (fixed in #36)
shipped uncaught. A real-browser (headless-Chromium) map harness is being
introduced on branch `fix/map-zero-height-261226-quiet-deer`; #45 should wire that
into a real CI gate and extend it across the OL components.

## A7 — LOW / embed — Light-DOM render, no Shadow DOM isolation

`mount.tsx:96,114` renders into the element's light DOM and imports global CSS
(A8) — two-way style collision with the host page.

**Resolution: DEFERRED (deliberate), residual LOW.** The clean fix (render into a
Shadow DOM with the CSS injected into that root) is a MEDIUM, cross-repo refactor
that would CUT the light-DOM cascade the `theodolite-embed.css` map-sizing fix
(#36/#4277, guarded by the #45 OL-render gate) depends on — re-introducing the
blank-map bug unless the sizing CSS is also moved into the shadow root AND the
storeminder host (which sizes the outer element expecting the cascade) AND the #45
harness (which `querySelector`s the light DOM) are all updated in lockstep. That
trade is not justified by a LOW finding with no reported live collision. A8's
containment (below) neutralises the only rules we author; the residual is the
class-namespaced vendor CSS. **Revisit only if a real host collision is ever
reported** — and then as a deliberate cross-repo effort (shadow root + sizing CSS
moved in + storeminder host + shadow-pierce the #45 harness), never a drive-by.

## A8 — LOW / embed — Global side-effect CSS imports

`import "ol/ol.css"` and `"react-querybuilder/dist/query-builder.css"` are
module-scope side effects that leak page-wide. Ties to A7.

**Resolution: CONTAINED (our CSS), residual LOW (vendor CSS).** The embed's own
`theodolite-embed.css` rules are now scoped under the custom-element tags
(`theodolite-dashboard .agent-page`, `theodolite-vector-overlay .vector-overlay`,
…), so the generically-named rules we author (`.agent-page`, `.choropleth`, …) can
no longer style a same-named element on the host page — proven by the #45 gate's
host-probe assertion (a page-level `.agent-page-overlay` outside any theodolite-*
element is NOT given our 320px flex floor), while both storeminder host shapes still
draw (the light-DOM cascade is preserved — the component tree mounts into the
custom element, so the scoped selectors still match). The remaining page-global
injection is the VENDOR stylesheets (`ol.*`, react-querybuilder), already
class-namespaced — left as-is and accepted as the documented LOW tail (removing it
requires Shadow DOM = A7, deferred).

## A9 — LOW / vendoring — No semver; sha-only release contract

Every package is `version: 0.0.0`; the embed ships as `embed-<sha>` Release
assets. StoreMinder vendors the embed with no version signal for breaking changes
to the `<theodolite-*>` public attribute/API surface. Recommend semver +
documented public-API contract + changelog.

## A10 — LOW / CI — No coverage measurement or gate

`ci.yml` runs `pnpm test` but never measures or gates coverage, so gaps like A6
are invisible.

## A11 — LOW / perf (map) — OL map re-mounts on array identity

`VectorOverlayMap.tsx:213` lists `layers` in the init-effect deps alongside the
`layerIdsKey` meant to prevent churn, so a fresh array each render full-remounts
the OL map. Same shape in `ChoroplethMap`.

---

## Positive findings (not vacuous)

- Package dependency graph is clean and acyclic
  (core ← query/geo/mock ← charts ← react ← embed ← playground).
- The untrusted-input DEGRADE contract (drop a bad layer/panel, keep the rest;
  malformed → `undefined`, non-fatal) is consistent and well-tested.
- Restricted-field redaction gates (`omitRestricted*`, `hideRestrictedFor`,
  `softRenderResponseKeys`) are extensively covered.
- The dual-shape `AgentPage` vs `Dashboard` resolution (`element.ts`) is
  documented, deterministic, and tested.

## Disposition

| Finding | Issue | Status |
|---|---|---|
| A1 validator drift (root; incl. #31) | #41 | **Fixed** — PR #46 (guard) + PR #39 (#31) |
| A3 auth-token in attribute | #42 | Open — MED hardening (traced: no live victim) |
| A4 module-global client factory | #43 | Open — MED |
| A5 ensureEqualArea silent Mercator | #44 | Open — MED |
| A6 OL-render coverage gate | #45 | Open — sequenced behind the browser-harness branch |
| A2 / A7–A11 | #40 | Enumerated on the umbrella tracker |
