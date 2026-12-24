<!-- SPDX-License-Identifier: Apache-2.0 -->
# Development, test, build, and deploy

Verified against this repo's `develop` branch (`package.json`,
`pnpm-workspace.yaml`, and each workspace package's own `package.json`
scripts) rather than transcribed from memory or older docs. If any command
here stops matching the repo, trust the repo.

## Package manager

`packageManager: "pnpm@9.15.9"` is pinned in the root `package.json`. There is
no local `pnpm` binary assumed to be on `PATH` in every environment -- invoke
it via `bunx pnpm@9.15.9 <command>` if a bare `pnpm` isn't available, or
reach for the underlying tool directly (`bunx vitest run`, `bunx eslint .`,
`bunx prettier --check .`) when you want to bypass pnpm's workspace filtering
for a single-package check.

Workspaces (`pnpm-workspace.yaml`): `packages/*`, `apps/*`, `mock-backend`.

## Local dev loop

```bash
pnpm install
pnpm dev
```

`pnpm dev` runs `@theodolite/mock-backend` (`tsx watch src/server.ts`,
serves the mock data-source contract on `:8787`) and `@theodolite/playground`
(Vite) in parallel. With no `.env` override, the playground talks to the
mock backend with zero config. Set `VITE_DATA_SOURCE_URL` in
`apps/playground/.env` to point the playground at any backend implementing
`docs/contract/data-source-contract-v0.md` (for example
`https://data-source.example/api`) -- there is no implicit production default
baked in, on purpose. There is no backend-specific adapter in this repo.

Hosts whose backend is not contract-shaped inject their own client instead:
`mount(el, { client })`, `mount(el, { dataSourceUrl, createClient })`, or, for
the `<theodolite-dashboard>` custom element,
`setDataSourceClientFactory(factory)` (all exported from `@theodolite/embed`).

## The four checks (run all four before every push -- see below for why)

```bash
pnpm -r run typecheck   # or: bunx pnpm@9.15.9 -r run typecheck
bunx vitest run          # full monorepo test suite (root-level "test" script;
                          # `pnpm -r run test` does NOT work -- no per-package
                          # "test" script exists, only the root one)
bunx eslint .
bunx prettier --check .  # NOT covered by `eslint .` -- a separate tool/config
```

**Run `format:check` every time, not just `lint`.** ESLint and Prettier are
configured as two separate tools here (`eslint-config-prettier` disables the
formatting-relevant ESLint rules so the two never fight, but neither runs the
other). A change that passes `eslint .` cleanly can still fail
`prettier --check .` -- this happened in practice in CI
(a single-quoted string in a new `console.warn` that local `lint` didn't
catch). Fixed with
`bunx prettier --write <files>`.

`pnpm typecheck` (root script) is `pnpm -r --filter "@theodolite/*" typecheck`
-- it runs every `@theodolite/*` package's own `tsc -p tsconfig.json --noEmit`
script. `apps/playground` and `mock-backend` are not `@theodolite/*`-scoped
by that filter in the root script, but each has its own `typecheck` script
too; `pnpm -r run typecheck` (no filter) covers all of them (8 of the 9
workspace packages print a typecheck step; the 9th, `@theodolite/embed`, has
no separate `test` target but does have `typecheck`).

## CI (GitHub Actions, per-PR)

Three required checks on every PR:

- **GitGuardian Security Checks**
- **build-embed** -- runs `packages/embed`'s `tsup` build (the actual
  production embed bundle build, not just a typecheck).
- **check** -- the combined typecheck + test + lint + `format:check` gate.
  This is the single check that would have caught the missed-`format:check`
  gap above if it hadn't been caught locally first.

A genuine CI run on this repo takes on the order of 30-60+ seconds per check;
a check that returns in 1-3 seconds is very likely a billing-block false
green/red, not a real pass/fail -- verify via the Actions run's actual log
content before trusting a suspiciously-fast result.

## Branches

- `develop` is the default branch; feature work merges here.
- `main` is the release line; promote with a PR whose head is `develop`.
- Both branches are protected by repository rulesets: changes land through
  a pull request with the required checks above passing, and force-pushes
  and deletion are blocked. The `main-from-develop` workflow additionally
  rejects PRs into `main` that aren't from `develop` (or `release/*` /
  `hotfix/*`).

## Documentation site

The docs site (Sphinx with the Read the Docs theme, Siege Analytics
styling, and a TypeDoc-generated API reference) lives in `docs/source/` and
is published to <https://siege-analytics.github.io/theodolite/> by the
`docs` workflow on every push to `develop`. Pull requests build it with
warnings treated as errors. To build it locally:

```bash
pnpm install --frozen-lockfile
pip install -r docs/requirements.txt
make -C docs html        # output in docs/build/html
```

## Building the embed bundle standalone

```bash
pnpm --filter @theodolite/embed run build   # tsup, single-file ESM output
```

Output filename is forced to `theodolite-embed.js` (not tsup's default
`theodolite-embed.global.js`) because the CI `build-embed` job's downstream
consumers -- the GitHub Release publish step and downstream consumers such as
a static-file server -- expect that exact name (`packages/embed/tsup.config.ts`
comment). Every dependency (the `@theodolite/*` workspace packages, react,
react-dom, react-querybuilder's CSS) is inlined into that one file; the
consuming host page has no import map or module-resolution step of its own.

## Isolating work (worktrees, not the shared checkout)

If you're working in an environment with a long-lived shared checkout of
this repo (multiple concurrent agents/sessions, a persistent dev container),
prefer `git worktree add <path> origin/develop -b <branch>` over committing
directly in the shared checkout -- a shared checkout accumulates other
in-flight sessions' uncommitted work, and mutating it risks clobbering work
that isn't yours.
