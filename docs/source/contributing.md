<!-- SPDX-License-Identifier: Apache-2.0 -->

# Contributing

Contributions are welcome. The canonical guide is
[CONTRIBUTING.md](https://github.com/siege-analytics/theodolite/blob/develop/CONTRIBUTING.md);
this page is the short version.

- By participating you agree to the
  [Code of Conduct](https://github.com/siege-analytics/theodolite/blob/develop/CODE_OF_CONDUCT.md).
- Report security issues through
  [SECURITY.md](https://github.com/siege-analytics/theodolite/blob/develop/SECURITY.md),
  not the issue tracker.

## Workflow

1. Branch from `develop` and open your pull request against `develop`.
   Pull requests are squash-merged.
2. Keep each pull request to one change. Describe the motivation and how
   you verified it.
3. Add or update tests with every behaviour change, and update the docs
   (including the [data-source contract](contract.md)) when public
   behaviour changes.
4. New source files carry the `SPDX-License-Identifier: Apache-2.0` header.

`main` holds released code. Only `develop`, `release/*` or `hotfix/*` may
merge into it, and each push to `main` publishes an `embed-<sha>` release.

## Checks

```sh
pnpm typecheck
pnpm test
pnpm lint
pnpm format:check
pnpm --filter @theodolite/embed build
```

CI also builds this documentation site on every pull request. To build it
locally, see the [API reference](reference.md) page.

## License

Theodolite is licensed under the
[Apache License 2.0](https://github.com/siege-analytics/theodolite/blob/develop/LICENSE).
Contributions are accepted under the same terms (Apache-2.0 §5).
