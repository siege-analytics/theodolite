/* SPDX-License-Identifier: Apache-2.0 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "tsup";

// Single source of truth for the embed's semver (A9): package.json `version`.
// Stamped into the bundle as `__THEODOLITE_EMBED_VERSION__` so the vendored
// artifact carries a compatibility signal (see src/version.ts +
// docs/contract/embed-public-api-v1.md).
const pkg = JSON.parse(
  readFileSync(
    fileURLToPath(new URL("./package.json", import.meta.url)),
    "utf8",
  ),
) as { version: string };

// The consumer (a host page) loads
// this file via <script type="module" src="..."> with no host-page wrapper
// script and no follow-up inline script calling into a global. @theodolite/embed is itself
// "type": "module", so ESM output matches both the real consumer and the
// package's own module semantics. Every dependency -- the @theodolite/*
// workspace packages, react, react-dom, and react-querybuilder's CSS --
// still must be inlined into the single output file, since there is no
// import map or module resolution step on the consuming page.
//
// IIFE was the original format here, but that was wrong for this consumer:
// tsup's IIFE output is a top-level `var <globalName> = ...` statement,
// which does NOT become a `window` global when the script is loaded with
// `type="module"` (module scripts don't leak top-level var/function
// declarations to the global object). Registration now happens as an
// import side effect (see src/index.ts) instead of via a global, so no
// consumer needs `window.Theodolite` at all.
export default defineConfig({
  entry: { "theodolite-embed": "src/index.ts" },
  format: ["esm"],
  platform: "browser",
  target: "es2022",
  minify: true,
  sourcemap: true,
  clean: true,
  dts: false,
  injectStyle: true,
  noExternal: [/.*/],
  // The vendored embed MUST be a SINGLE file (the host loads one
  // `theodolite-embed.js` via <script type="module">; storeminder vendors that
  // one file, no import map / chunk server). A transitive dependency that uses a
  // dynamic `import()` (jspdf → html2canvas/dompurify, #4206 export PDF) would make
  // tsup code-split into sibling chunks the vendoring can't carry. Force everything
  // into the one output file.
  splitting: false,
  // tsup's default IIFE output filename is "<name>.global.js" (the format
  // suffix is applied even with a single format configured). The CI
  // build-embed job's downstream consumers -- the GitHub Release publish
  // step and a static-file server -- expect the plain
  // "theodolite-embed.js" name, so the extension mapping is overridden to
  // drop the "global" infix.
  outExtension() {
    return { js: ".js" };
  },
  esbuildOptions(options) {
    options.define = {
      ...options.define,
      "process.env.NODE_ENV": JSON.stringify("production"),
      __THEODOLITE_EMBED_VERSION__: JSON.stringify(pkg.version),
      // Substituted as a whole literal so the marker survives minification as a
      // single greppable string (a `\`...${EMBED_VERSION}\`` template is kept as
      // a runtime interpolation instead, which a non-executing grep can't read).
      __THEODOLITE_EMBED_VERSION_MARKER__: JSON.stringify(
        `THEODOLITE_EMBED_VERSION=${pkg.version}`,
      ),
    };
  },
});
