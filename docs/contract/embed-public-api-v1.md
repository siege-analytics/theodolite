<!-- SPDX-License-Identifier: Apache-2.0 -->

# `@theodolite/embed` public API contract — v1

Status: **stable surface, 0.x semver** (A9, hostile-review 2026-12).

This document defines the **public, host-facing surface** of the vendored
`theodolite-embed.js` bundle and the compatibility promise around it. Anything
listed here is what a host (e.g. StoreMinder) is allowed to depend on; anything
not listed is internal and may change without notice.

## What a host depends on

The bundle is consumed as a first-party static asset:

```html
<script type="module" src="/static/theodolite/theodolite-embed.js"></script>
```

Loading it registers two custom elements as an import side effect (no wrapper
script, no `window` global — see `tsup.config.ts`).

### Custom elements

| Element | Attribute | Required | Meaning |
| --- | --- | --- | --- |
| `<theodolite-dashboard>` | `data-source-url` | yes | Origin-absolute base the client appends `/registry`, `/query`, `/capabilities`, `/features` to (e.g. `/theodolite/v0`). |
| | `dashboard-spec` | yes | JSON `DashboardSpec` **or** `AgentPageSpec` (`@theodolite/core` `specs.ts`), validated on the untrusted path. |
| | `auth-token` | no | Bearer token. **Also settable as the `.authToken` DOM property** (#42) — prefer the property; the attribute serializes into HTML snapshots. |
| `<theodolite-vector-overlay>` | `overlay-spec` | yes | JSON `MultiLayerMapSpec` (`layers` + optional `basemap` + `projectionCode`). Backend-less: draws host-fed inline GeoJSON, no `data-source-url`. |

Attributes are read in `connectedCallback`. Post-mount attribute mutation is
**not yet observed** (A2 / #40) — treat the element as configure-once until that
lands; it will be an additive, non-breaking change.

### JS module exports (for host-page script consumers)

`mount`, `mountVectorOverlay`, `resolveClient`, `setDataSourceClientFactory`,
`overlaySpecFromRawJson`, `defineTheodoliteDashboard`,
`defineTheodoliteVectorOverlay`, `THEODOLITE_DASHBOARD_TAG`,
`THEODOLITE_VECTOR_OVERLAY_TAG`, and the types `DataSourceClientFactory`,
`MountOptions`, `VectorOverlayMountOptions`.

Plus the version signal (below): `EMBED_VERSION`,
`THEODOLITE_EMBED_VERSION_MARKER`.

### Basemaps

`BasemapId` accepts `"osm" | "osm-hot" | "none"` and the same-origin
`FirstPartyBasemap` object (`raster-xyz` `url` or `vector-style` `styleUrl`,
both root-relative — an absolute/protocol-relative value is rejected). A host
whose policy forbids external tile hosts uses a `FirstPartyBasemap`.

## Versioning

- **`version`** lives in `packages/embed/package.json` and is the single source
  of truth. It is stamped into the built bundle at build time
  (`__THEODOLITE_EMBED_VERSION__`, `src/version.ts`), so the vendored artifact
  carries its own version:
  - runtime: `import { EMBED_VERSION } from "@theodolite/embed"`;
  - without executing it: `grep THEODOLITE_EMBED_VERSION= theodolite-embed.js`.
- **GitHub Release tag** stays `embed-<sha>` — the IMMUTABLE identity a host
  pins. The Release title/notes also carry the semver, so `embed-<sha>` ↔
  `vX.Y.Z` is recorded. StoreMinder's `THEODOLITE_EMBED_VERSION.txt` keeps the
  `embed-<sha>` + sha256 as identity; `EMBED_VERSION` is the **compatibility**
  signal layered on top.

### What a version bump means (semver, 0.x)

While `0.x`: the surface is documented and reasonably stable but may still
change; a **MINOR** bump (`0.1.0 → 0.2.0`) may carry a breaking change to this
surface and MUST be listed in `CHANGELOG.md`. A **PATCH** bump
(`0.1.0 → 0.1.1`) is a backward-compatible fix. On reaching `1.0.0` the normal
MAJOR/MINOR/PATCH rules apply.

A change is **breaking** (and must bump accordingly + appear in the changelog) if
it: removes/renames a custom element, tag constant, attribute, or export;
changes the required attribute set; changes the accepted shape of
`dashboard-spec` / `overlay-spec` in a way that rejects previously-valid input;
or removes an accepted `BasemapId` form. Adding a new element, attribute,
export, or accepted spec field is **additive** (MINOR / PATCH).

Every change to this surface updates `packages/embed/CHANGELOG.md` in the same
PR.
