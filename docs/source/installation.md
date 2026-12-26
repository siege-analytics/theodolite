<!-- SPDX-License-Identifier: Apache-2.0 -->

# Installation

The `@theodolite/*` packages are not published to npm yet. There are two
ways to use Theodolite today: load the prebuilt embed bundle, or work from
source in the pnpm workspace.

## Option 1: the prebuilt embed bundle

Each push to `main` publishes the embed bundle as a GitHub Release named
`embed-<short-sha>`, with two assets:

- `theodolite-embed.js`, a single-file, minified ES module
- `theodolite-embed.js.map`, its source map

Download a pinned release from the
[Releases page](https://github.com/siege-analytics/theodolite/releases) and
serve it from your own origin. Everything is inlined in the bundle (the
`@theodolite/*` packages, React, React DOM and the query-builder CSS), so the
host page needs no import map and no bundler:

```html
<script type="module" src="/static/theodolite-embed.js"></script>

<theodolite-dashboard
  data-source-url="https://data-source.example/api"
></theodolite-dashboard>
```

Importing the bundle registers the `<theodolite-dashboard>` element as a
side effect. See [Usage](usage.md) for its attributes and for `mount()`.

## Option 2: from source

Requirements: **Node.js 22** and **pnpm 9**. The exact pnpm version is
pinned in `package.json` (`packageManager`); `corepack enable` picks it up.

```sh
git clone https://github.com/siege-analytics/theodolite.git
cd theodolite
pnpm install --frozen-lockfile
pnpm dev
```

`pnpm dev` starts the mock backend on `http://127.0.0.1:8787` and the Vite
playground in parallel. With no `.env`, the playground talks to the mock
backend with no other configuration.

To point the playground at your own backend, set `VITE_DATA_SOURCE_URL` in
`apps/playground/.env` to the mount point of any service that implements the
[data-source contract](contract.md). There is deliberately no built-in remote
default.

### Build the embed bundle yourself

```sh
pnpm --filter @theodolite/embed build
```

The output is `packages/embed/dist/theodolite-embed.js` (plus its source
map). It's the same file the release job publishes.

### Checks

These are the checks CI runs on every pull request:

```sh
pnpm typecheck
pnpm test
pnpm lint
pnpm format:check
pnpm --filter @theodolite/embed build
```

If `pnpm` isn't on your `PATH`, `bunx pnpm@9.15.9 <command>` works too; see
[Development](development.md).
