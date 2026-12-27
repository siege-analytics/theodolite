<!-- SPDX-License-Identifier: Apache-2.0 -->

# Changelog — `@theodolite/embed`

All notable changes to the embed's host-facing public surface (see
[`docs/contract/embed-public-api-v1.md`](../../docs/contract/embed-public-api-v1.md)).
This project adheres to [Semantic Versioning](https://semver.org/) (0.x rules;
see the contract). The `embed-<sha>` Release tag remains the immutable identity;
the version here is the compatibility signal.

## [0.1.0] — 2026-12-27

First versioned release (A9 — the bundle previously shipped as `version: 0.0.0`
with no vendor-readable version signal).

### Added

- `EMBED_VERSION` export and the greppable `THEODOLITE_EMBED_VERSION_MARKER`,
  stamped into the bundle at build time from `package.json`.
- `docs/contract/embed-public-api-v1.md` — the documented public surface and the
  semver / breaking-change policy.

### Public surface at 0.1.0 (baseline)

- Custom elements `<theodolite-dashboard>` (`data-source-url`, `dashboard-spec`,
  `auth-token` + `.authToken` property) and `<theodolite-vector-overlay>`
  (`overlay-spec`).
- Exports `mount`, `mountVectorOverlay`, `resolveClient`,
  `setDataSourceClientFactory`, `overlaySpecFromRawJson`,
  `defineTheodoliteDashboard`, `defineTheodoliteVectorOverlay`,
  `THEODOLITE_DASHBOARD_TAG`, `THEODOLITE_VECTOR_OVERLAY_TAG` and their types.
- `BasemapId`: `"osm" | "osm-hot" | "none"` and same-origin `FirstPartyBasemap`
  (`raster-xyz` / `vector-style`).

Documenting this baseline is not itself a behavioural change — it ratifies the
surface already shipped in `embed-13b031b`.
