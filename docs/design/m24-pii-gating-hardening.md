<!-- SPDX-License-Identifier: Apache-2.0 -->

# m24 — Harden client-side PII/donor field-restriction gating

Fixes the four blocking findings from the hostile-review pass of the PII-gating
layer (CRITICAL-1, MAJOR-1, MAJOR-2, MAJOR-3), plus the three MINOR / NIT items folded
in while touching the same code (MINOR-1, MINOR-2, MINOR-3, NIT-1).

## Context

Theodolite enforces no governance of its own: it reads the `/capabilities`
descriptor and adapts the UI, and never invents suppression/entitlement logic
client-side (see `CURSOR_KICKOFF.md`). The client-side field-restriction path is
therefore a **defense-in-depth** layer over a server that is the real gate. The
The review found that this layer was not actually dependable — its guarantee held
only under a narrow conjunction of conditions, each independently violable on the
freshly-merged `AgentPage` path, and it never gated the visible table at all.

None of these are observable failures today (the mock backend has no restricted
data and no real PII flows through `AgentPage` yet), but they become live the
moment Slice 4 wires `AgentPage` to real backend data — which is exactly the gate
the review holds. The fixes are made now, while the code is cheap to change.

## Two orthogonal gates

The fix separates two gates that were previously conflated (or missing), each
driven straight off the capabilities descriptor — no invented policy:

| Gate | Signal (from `/capabilities`) | Effect |
|---|---|---|
| **Visibility** (fetch + display) | `entitlement` (`public` ⇒ hide restricted) | restricted fields are not fetched and not rendered for an un-entitled viewer |
| **Export** | `export.restrictedFieldsExportable` | a *visible* restricted field is still stripped from CSV/GeoJSON unless exportable |

A public viewer sees neither on screen nor in export. A staff viewer whose
capabilities set `restrictedFieldsExportable:false` sees the column on screen but
cannot export it. Both signals are read off the descriptor; the mapping
`public ⇒ hide` already existed for the builder dropdown and is now the single
source of truth (`hideRestrictedFor`).

Both gates **fail closed**: an unresolved / missing capability is treated as
"most restrictive", never "allow".

## Findings → fixes

### CRITICAL-1 — `AgentPage` export gate was fail-open without capabilities
`AgentPage`'s registry/capabilities fetch was independent of, and unsequenced
with, its per-dataset query fetch. A failed/slow `/capabilities` left
`capabilities === undefined` while queries still resolved and rendered, and
`restrictedExportKeys(registry, undefined)` returned `[]` (nothing omitted).

**Fix (two layers):**
1. **Gate rendering on `registryReady`** — a flag set only after registry **and**
   capabilities both resolve, mirroring `QueryWorkbench`'s existing invariant
   (the review's SAFE-1). The features and per-dataset query effects no longer
   fire until it is set, so no facet/map data — and therefore no export
   affordance — exists before the gate can enumerate restricted fields. Removes
   the transient window on the happy path too.
2. **`restrictedExportKeys` fails closed** — it now returns the restricted keys
   unless capabilities are loaded *and* explicitly say
   `restrictedFieldsExportable === true`. `capabilities === undefined` (or a
   missing `export` block) omits, rather than returning `[]`. This is the
   tested belt that keeps even a hypothetically-ungated render safe (NIT-1: it
   still cannot act without a registry, which is why layer 1 is also required).

### MAJOR-1 — alias-mismatch export bypass on `AgentPage`
The omit set was keyed on `aliasForField(field.id)`, but `AgentPage` datasets
come from untrusted JSON (`agentPageFromUnknown` → `querySpecFromUnknown`) whose
`select[].as` is copied verbatim, and the adapter keys response columns by that
`as`. A crafted `{ field: "committee.donor_name", as: "dn" }` produced a column
keyed `"dn"` that the alias-keyed omit set (`"committee_donor_name"`) missed.

**Fix:** new `restrictedResponseKeys(registry, select)` joins each select's
`field` → registry `suppressionClass` and omits by that select's **own** `as`, so
a non-canonical alias is caught. `AgentPage` computes its per-dataset omit set
this way. (`QueryWorkbench` is unaffected — it rebuilds selects from the registry,
so its aliases are always canonical; it keeps the canonical-alias
`restrictedExportKeys`.)

### MAJOR-2 — visible table/top-N/map was never gated; `selectsFromRegistry` fetched restricted for everyone
Restriction was applied only inside the CSV/GeoJSON sinks. Any restricted column
reaching a response was always on screen (DOM scraping leaks the same PII), and
`selectsFromRegistry` selected every field regardless of entitlement.

**Fix (both sub-parts):**
- **Fetch gate:** `selectsFromRegistry(registry, { hideRestricted })` drops
  restricted fields from the selected set; `specFromParts` threads it;
  `QueryWorkbench` passes `hideRestrictedFor(capabilities)`. A public viewer's
  default query no longer *requests* restricted fields.
- **Display gate:** new `omitResponseColumns(response, keys)` drops restricted
  columns from both `columns` and every row. `AgentPage` (whose datasets are
  config-driven and cannot be filtered at fetch without a registry) applies it at
  the render boundary for un-entitled viewers, so restricted data is dropped from
  the table, top-N, **and** the map — not just export.

### MAJOR-3 — legacy registry path defaulted a missing `suppressionClass` fail-open
The legacy `subjects[]` path defaulted an omitted `suppressionClass` to
`"bucketed"` (non-county) or `"public"` (county) — never `"restricted"`. Since
`restrictedExportKeys` filters strictly on `=== "restricted"`, an untagged
donor/money field stayed exportable.

**Fix:** default to `"restricted"` (fail closed), matching the canonical
`fields[]` path's fail-loud discipline. Correctly-tagged fields are unaffected;
the only cost is that a genuinely-public-but-untagged legacy field is
over-restricted until the backend tags it — the safe direction to err.

### MINOR-1 / MINOR-2 / MINOR-3 (folded in)
- **MINOR-1** — `restrictedExportKeys` now uses an explicit fail-closed branch and
  `capabilities?.export?.restrictedFieldsExportable` (optional chain through
  `export`), so a hand-built capabilities object missing `export` no longer
  throws.
- **MINOR-2** — `assertValidCanonicalCapabilities` now rejects a self-contradictory
  canonical object (`entitlement:"public"` + `restrictedFieldsExportable:true`)
  fail-loud rather than trusting the server's contradiction.
- **MINOR-3** — both `AgentPage` and `QueryWorkbench` reset `registryReady` to
  `false` at the start of the registry/capabilities effect, so a `client` prop
  swap cannot briefly gate new-client data by the previous client's stale
  capabilities.

## Where the logic lives (and why)

There are no React component tests in this repo. The security-relevant logic is
therefore pushed into **pure, unit-tested functions** in `@theodolite/query`
(`hideRestrictedFor`, `restrictedExportKeys`, `restrictedResponseKeys`,
`omitResponseColumns`, `selectsFromRegistry`/`specFromParts` gating) and in the
registry adapter (`assertValidCanonicalCapabilities`). The React
components (`AgentPage`, `QueryWorkbench`) are thin wiring around these tested
functions and mirror `QueryWorkbench`'s already-established `registryReady`
invariant. The tested fail-closed functions carry the guarantee even if the
React gate were bypassed.

## Test coverage

`pnpm typecheck` 8/8 · `pnpm test` **172 → 188** (+16) · `pnpm lint` · `pnpm
format:check` — all green. New tests:
- `spec.test.ts`: fail-closed `restrictedExportKeys` (caps undefined / missing
  `export`), `hideRestrictedFor`, `selectsFromRegistry`/`specFromParts`
  `hideRestricted`, `restrictedResponseKeys` (canonical + non-canonical alias),
  `omitResponseColumns` (drops from columns+rows, no mutation, empty no-op).
- Legacy-registry adapter tests: MAJOR-3 (untagged legacy field ⇒ `restricted`; tagged field
  preserved), MINOR-2 (public+exportable throws; staff+exportable allowed).

## Round-2 review follow-up (three new findings)

An independent hostile review of the round-1 fix (`5a3b057`) returned **Block**
with three findings the first pass left open. Each turned out to be a case where
a gate that *looked* closed was still reachable through the untrusted-ingestion
path (`agentPageFromUnknown` / `dashboardFromUnknown`) or through React effect
timing. All three are fixed on top of `5a3b057`.

### R2-CRITICAL — bare/unprefixed `select[].field` bypassed `restrictedResponseKeys`
`restrictedResponseKeys` matched an untrusted `select[].field` against the
registry's **subject-prefixed** canonical id (`"committee.donor_name"`) by exact
string equality. But a host adapter that strips the subject prefix sends the field
**bare** on the wire, and it is a no-op pass-through when the id is already bare.
So a crafted `AgentPageSpec` dataset with `select[].field = "donor_name"` (bare,
not `"committee.donor_name"`) was invisible to the exact-match check, went out
unprefixed, and the real restricted value came back and rendered/exported with
zero mitigation. The reviewer reproduced it end-to-end
(`agentPageFromUnknown → restrictedResponseKeys → host query translation → omitResponseColumns`).

**Fix:** field identity is now normalized subject-prefix-**insensitively**.
`restrictedFieldIds(registry)` enumerates every restricted field in *both* its
prefixed and bare forms, and `isRestrictedFieldRef` also checks the reference's
own bare form — so a restricted field is recognized whether an untrusted spec
names it canonically or bare. This fails **closed**: if two subjects share a
bare field name and only one is restricted, a bare reference to either is
treated as restricted (the safe direction for a PII gate). `stripSubjectPrefix`
in the adapter is unchanged — its bare pass-through is correct for its own
purpose; the fix lives entirely in the query package's identity comparison.

### R2-MAJOR-a — client-swap race falsified the `registryReady` reset (both components)
The round-1 `MINOR-3` reset (`setRegistryReady(false)` at the top of the
registry/capabilities effect) did **not** actually prevent stale-capabilities
leakage. All three client-dependent `useEffect`s fire in the same React commit
when the `client` prop changes, each closing over that render's already-captured
`registryReady` (still `true` from the prior client). `setRegistryReady(false)`
inside the first effect does not retroactively change the value the other two
effects captured in the same pass — so the features/query effects fired against
the **new** client using the **old** client's gating decisions, before the new
client's own capabilities resolved. The reviewer reproduced a query firing at
the new client within ~4 flushed microtasks of the swap.

**Fix:** a `readyClientRef` (`useRef`) tracks *which* client's registry +
capabilities have resolved, set **synchronously** (not via `setState`, which
batches). The registry effect clears it to `undefined` synchronously at the top
of every run and sets it to the current `client` only after that client's
registry + capabilities resolve (immediately before flipping `registryReady`).
The features and dataset-query effects now gate on
`readyClientRef.current === client` in addition to `registryReady`, so within
the same commit as a swap they see the ref no longer matches and bail — the
query cannot fire against a client whose own capabilities have not resolved.
Applied to **both** `AgentPage` and `QueryWorkbench`. The `false → true`
transition of `registryReady` still guarantees the data effects re-run once the
new client is ready, so legitimate queries are unaffected.

### R2-MAJOR-b — `where` predicate was a suppression-bypass oracle
`specFromParts` filtered `select` by `hideRestricted` but passed `where`
through unfiltered, and `QueryWorkbench.loadSpec` / the AgentPage untrusted
dataset path copy an untrusted `where` tree straight toward the wire. An
un-entitled viewer who cannot *select* a restricted field could still
**reference it in a filter predicate** and binary-search its value from the
result count/presence, defeating the SELECT-side gate entirely.

**Fix (client-side half of a defense-in-depth gate):** new `omitRestrictedWhere`
recursively strips every `where` leaf whose field is restricted (using the same
prefix-insensitive identity as R2-CRITICAL), at any nesting depth. `specFromParts`
applies it whenever `hideRestricted` holds — the QueryWorkbench chokepoint — and
`withRestrictedWhereOmitted` applies the same strip to each untrusted AgentPage
dataset query before dispatch (AgentPage sends dataset queries directly, not via
`specFromParts`). An entitled viewer's `where` is untouched.

**`acs` sibling-path (caught by the re-review of this round's diff).** A fresh
hostile review of the round-2 diff found the first `where`-strip left the
`acs` dataset exposed: `QueryWorkbench` builds `acsSpec` via `specFromParts` with
a **narrowed** registry (`{ ...registry, fields: acsFields }`) so the acs query
selects only `acs.*` fields. But `specFromParts`'s internal strip then ran
against that acs-only registry, so a restricted **non-acs** predicate (e.g. an
untrusted `donor_name` loaded via `loadSpec` into `datasetWhere["acs"]`) was not
recognized and survived onto the acs query — the same oracle, on a sibling path,
for a public viewer. Fixed by pre-stripping `datasetWhere["acs"]` against the
**full** registry (`omitRestrictedWhere`) before narrowing; `specFromParts`'s own
strip remains as a second layer. Regression test:
`QueryWorkbench.test.tsx` "strips a restricted non-acs predicate from the acs
query for a public viewer" (confirmed to fail without the pre-strip).

**Residual server-side dependency:** Theodolite enforces no governance of its
own; the server is the authoritative gate (see the "Context" section above and
`CURSOR_KICKOFF.md`). The client-side strip closes the oracle for the Theodolite
UI itself, but a caller bypassing the UI and POSTing a restricted-field `where`
directly to the backend must still be rejected server-side — the backend must never
honor a restricted-field filter for a public caller. That enforcement lives in
the backend's where-validation, outside this repo;
the client mitigation here is defense-in-depth over it, not a replacement.

**Tracked follow-up — resolved:** `AgentPage`
previously did not gate its **fetched select set** by entitlement — it sent
each untrusted `dataset.query.select` verbatim and only dropped restricted
columns at the display/export boundary (`omitResponseColumns` / `omitByDataset`).
A public `AgentPage` viewer's restricted column *values* crossed the wire into
in-memory `responses` state even though they were never rendered or exported,
unlike `QueryWorkbench`, which fetch-gates via `selectsFromRegistry(hideRestricted)`.

**Fix:** `omitRestrictedSelect`/`withRestrictedSelectOmitted` (`spec.ts`) strip
restricted `select` entries using the identical bare/canonical-insensitive
identity `omitRestrictedWhere` already uses — no new matching logic, same
hostile-reviewed guarantee applied to a second field. Both `AgentPage.tsx`
call sites (the initial dataset-fetch effect and the Slice-3 "See all" requery)
now apply `withRestrictedFieldsOmitted`, a single function composing BOTH the
select- and where-side strips, so a future call site cannot apply one gate
while forgetting the other — the exact split-application shape that was this
gap's own origin. A dataset whose entire `select` becomes empty after stripping
(every one of its fields restricted for the viewer) is not dispatched at all —
the facet/map shows its existing "nothing loaded" fallback rather than a wire
shape (`select: []`) nothing in `querySpecFromUnknown`'s validated-spec contract
anticipates.

## Round-2 test coverage

`pnpm test` **188 → 205** (+17), 20 → 22 files. `typecheck` 8/8 · `lint` ·
`format:check` — all green. New tests:
- `spec.test.ts` (+14): `restrictedResponseKeys` bare-field bypass (bare id,
  canonical id, bare-aliased-to-non-canonical, non-restricted bare left alone);
  `omitRestrictedWhere` (bare leaf, canonical leaf, nested pruning, absent
  registry/where no-ops); `specFromParts` where-strip (dropped for un-entitled,
  kept for entitled, non-restricted predicate preserved);
  `withRestrictedWhereOmitted` (strips + drops emptied where, keeps survivor,
  no-where passthrough).
- **First React component tests in the repo** (`AgentPage.test.tsx`,
  `QueryWorkbench.test.tsx`, +3): each fires a client swap under React Testing
  Library + jsdom and asserts no query reaches the new client until *its own*
  capabilities resolve; plus the acs-sibling `where`-oracle test above. All were
  confirmed to **fail** without their respective fix (verified by temporarily
  removing the guard / pre-strip). `vitest.config.ts`
  now includes `*.test.tsx`; a shared `testClient.ts` provides a deferred-
  resolution mock `DataSourceClientLike`. RTL + jsdom were already present in
  the workspace's installed toolchain.

## Select-side fetch gate

`spec.test.ts` (+10): `omitRestrictedSelect`/`withRestrictedSelectOmitted`
(bare id, canonical id, all-restricted → empty array, absent registry,
non-restricted left alone) and `withRestrictedFieldsOmitted` (both gates
applied in one call; absent registry leaves the spec untouched). `AgentPage.test.tsx`
(+4): asserts on the raw `QuerySpec.select` dispatched to the mock client, not
rendered/exported output — a restricted field never reaches the wire for a
public viewer at either call site (initial fetch, See-all requery); an
entitled viewer's select is unchanged; a dataset whose entire select is
restricted is never dispatched at all. All four confirmed to **fail** without
the fix (verified by temporarily reverting `withRestrictedFieldsOmitted` back
to the pre-fix `withRestrictedWhereOmitted` at both call sites) — one test's
first draft used a content-based (not positional) lookup for the "donors"
dataset's dispatched call and passed even without the fix, because once
`donor_name` is stripped the "donors" and "map" calls become structurally
identical; caught during the fails-on-revert check and rewritten to identify
the call positionally.
