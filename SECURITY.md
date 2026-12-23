# Security Policy

## Reporting a vulnerability

Please **do not** open a public issue, discussion or pull request for a
suspected vulnerability.

Report it privately through GitHub's
[private vulnerability reporting](https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability):
open the repository's **Security** tab and choose **Report a vulnerability**.

Please include:

- the affected package(s) (`@theodolite/core`, `query`, `react`, `embed`, …)
  and version or commit;
- a description of the issue and its impact;
- steps or a minimal spec/payload to reproduce it.

We aim to acknowledge reports within five working days and to agree a
disclosure timeline with you once the issue is confirmed.

## Scope

Theodolite is a client-side library. It renders what a data-source backend
returns and applies defense-in-depth gating of restricted fields in the
browser, but **governance (suppression, entitlement, field restriction) must
be enforced by the backend** — see
[`docs/contract/data-source-contract-v0.md`](docs/contract/data-source-contract-v0.md).
Reports that a backend can be bypassed by calling it directly are out of
scope here unless Theodolite itself sends a request it should not, or
exposes restricted values it was told to hide.

Examples of in-scope issues:

- restricted field values reaching the wire or the DOM for a viewer whose
  capabilities say they must not;
- injection (HTML/script) through spec, registry or response content;
- the embed bundle or custom element enabling cross-origin data leakage.

## Supported versions

Only the latest commit on `main` and the most recent `embed-*` release are
supported with security fixes.
