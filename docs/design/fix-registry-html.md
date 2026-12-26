<!-- SPDX-License-Identifier: Apache-2.0 -->
# Design note: /registry must not be the playground HTML

## Context

Safari reports `/registry returned 200 (text/html)`. Curl to `localhost:5173/registry` (Vite on `[::1]`) returns `index.html`. Curl to `127.0.0.1:8787/registry` returns JSON. The mock is fine; Vite's SPA fallback is answering the contract paths.

## Goal

Contract GETs from the playground never receive HTML. Relative `/registry` is proxied before the HTML fallback. The playground may also call the mock origin directly.

## Acceptance

- A GET of `/registry` on the Vite port is JSON when the mock is up.
- `pnpm test` and `pnpm typecheck` pass.
