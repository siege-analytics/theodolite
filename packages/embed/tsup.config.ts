/* SPDX-License-Identifier: Apache-2.0 */
import { defineConfig } from "tsup";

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
    };
  },
});
