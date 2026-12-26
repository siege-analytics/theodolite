<!-- SPDX-License-Identifier: Apache-2.0 -->
# M19: Playground embed host page

## Problem

`mount()` and `defineTheodoliteDashboard()` exist, but the playground
has only one HTML entry. M5 in CURSOR_KICKOFF.md asks for a second host
page that proves embedding.

## Approach

Add `apps/playground/embed.html` plus `src/embed.ts`. The script
registers the custom element and sets `data-source-url` to
`window.location.origin` so the Vite mock proxy is used. Vite lists
both HTML files as build inputs.

## Alternatives rejected

An iframe of the main playground would still boot the full draught
chrome, not the embed API. Calling `mount()` only in a React root
would skip the custom-element path that hosts actually copy.

## Blast radius

- Vite config: LOW (extra rollup input)
- embed package: LOW (no API change)
- Playground package.json: LOW (workspace dep)

## Scope boundary

No auth-token demo, no iframe sandbox, no separate embed CSS bundle.
