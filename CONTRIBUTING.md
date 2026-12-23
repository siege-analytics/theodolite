# Contributing to Theodolite

Thanks for your interest in improving Theodolite. This document covers how
to set up the workspace, the branch model, and what a pull request needs.

By participating you agree to follow our [Code of Conduct](CODE_OF_CONDUCT.md).
Security issues go through [SECURITY.md](SECURITY.md), not the issue tracker.

## Development setup

Requirements: Node.js 22 and pnpm 9 (the exact version is pinned in
`package.json`'s `packageManager` field; `corepack enable` will pick it up).

```sh
pnpm install --frozen-lockfile
pnpm dev          # mock backend on :8787 + playground
```

See [`docs/development.md`](docs/development.md) for the workspace layout,
the mock backend, and how to point the playground at your own backend.

## Checks

Every pull request must pass the same checks CI runs:

```sh
pnpm typecheck
pnpm test
pnpm lint
pnpm format:check
pnpm --filter @theodolite/embed build
```

Add or update tests with every behavior change. Tests that assert on what
is sent over the wire (not just what is rendered) are preferred for anything
touching restricted-field gating.

## Branch model

- `develop` is the integration branch. Open feature and fix pull requests
  against `develop`; they are squash-merged.
- `main` holds released code. Only `develop`, `release/*` or `hotfix/*`
  branches may be merged into `main` (enforced by the `from-develop` check).
  Each push to `main` publishes an `embed-<sha>` release of the embed bundle.

## Pull requests

- Keep each pull request focused on one change and describe the motivation
  and how you verified it.
- Link the issue it resolves, if any.
- Update docs (`docs/`, package READMEs, the data-source contract) when you
  change public behavior or the contract.
- New source files carry the `/* SPDX-License-Identifier: Apache-2.0 */`
  header used throughout the repo.

## License

Theodolite is licensed under the [Apache License 2.0](LICENSE). By submitting
a contribution you agree that it is licensed under the same terms
(Apache-2.0 §5).
