/* SPDX-License-Identifier: Apache-2.0 */

/**
 * The embed bundle's semantic version (A9 — vendoring version signal).
 *
 * StoreMinder (and any host) vendors the built `theodolite-embed.js` as a raw
 * first-party static asset identified by its `embed-<sha>` GitHub Release tag —
 * an IMMUTABLE identity, but not a COMPATIBILITY signal. This constant is the
 * compatibility signal: it is stamped into the bundle at build time from
 * `packages/embed/package.json`'s `version` (see `tsup.config.ts`, which defines
 * `__THEODOLITE_EMBED_VERSION__`), and it follows the public-API contract in
 * `docs/contract/embed-public-api-v1.md` — a breaking change to any documented
 * custom element / attribute / export bumps it per that contract.
 *
 * A vendor can therefore read the version directly out of the vendored file
 * (grep `THEODOLITE_EMBED_VERSION=`) or at runtime (`EMBED_VERSION` export) to
 * decide whether a new bundle is a safe drop-in.
 *
 * `__THEODOLITE_EMBED_VERSION__` is replaced by `tsup` at build time. In the
 * non-bundled paths (`tsc` typecheck, `vitest`, direct source import) the define
 * is absent, so it falls back to a `-dev` sentinel rather than throwing. The
 * `embedVersionMatchesPackage` test pins the built value to package.json.
 */
declare const __THEODOLITE_EMBED_VERSION__: string | undefined;
declare const __THEODOLITE_EMBED_VERSION_MARKER__: string | undefined;

export const EMBED_VERSION: string =
  typeof __THEODOLITE_EMBED_VERSION__ === "string"
    ? __THEODOLITE_EMBED_VERSION__
    : "0.0.0-dev";

// A greppable marker so a vendor can read the version out of the minified
// bundle WITHOUT executing it. Both halves are build-time defines substituted as
// whole string literals (see tsup.config.ts) — the marker is NOT built by
// interpolating `EMBED_VERSION`, because the minifier keeps that as a runtime
// template a grep can't read. The two defines come from the same package.json
// `version`, so they cannot disagree; the fallback mirrors `EMBED_VERSION`.
export const THEODOLITE_EMBED_VERSION_MARKER: string =
  typeof __THEODOLITE_EMBED_VERSION_MARKER__ === "string"
    ? __THEODOLITE_EMBED_VERSION_MARKER__
    : `THEODOLITE_EMBED_VERSION=${EMBED_VERSION}`;
