# ADR-0042: Shipped Example Asset Workspace — Bundled Community Institute Auckland Data, Replace/Merge Semantics

- **Status:** Approved — amended by ADR-0081 (the example fetches documents from the BSI library)
  — amended by ADR-0106 (tabs, search and filters on the Assets page)
  — amended on 2026-12-23 by the PO (the example organization is called Community Institute Auckland; RECPLAST is the name of BSI's own example)
  — amended by ADR-0091 (the example has relations)
- **Date:** 2026-12-05
- **Deciders:** Product owner (ticket #4: button, shipped file, "ask replace or merge", no
  duplicates, align with the golden mapping), engineering (merge semantics, packaging,
  observability)
- **Decided by:** product owner (scope of #4, example file provided 2026-11-18, `client-pc` →
  "IT-Systeme" per ADR-0039; 2026-12-05: the three golden-only entries become full assets, 97);
  engineering (everything below marked as an engineering choice, and the example data in §1a)
- **Amends:** ADR-0026 §2 ("an upload replaces the whole list") — still true for uploads; the
  shipped example is the one source that can also be merged in.
- **Decision IDs:** ADR-0042 (references ADR-0002, ADR-0012, ADR-0026, ADR-0031, ADR-0039)

## Context

`todo.md` #4: trying TALOS today needs a prepared asset list (CSV trio or workspace JSON). The PO
provided an example asset workspace in the existing workspace-JSON format (ADR-0031 §7) and asked
for a button on `#/assets` that loads it — shipped with the app, no network, labels from the
locale files — and, when the workspace already holds data, a choice between replacing and merging,
without ever duplicating anything.

Checked against the golden data (`tests/data/golden/community-institute/`) before shipping:

- The provided file holds **23 asset types and 94 assets** (the ticket text says 97 assets). All
  23 types and all 94 assets are field-for-field identical to the golden data. The golden set has
  three more placeholder entries (types `network-internal`, `network-external`, `users`; assets
  `N901`, `N902`, `U001`) that are not in the provided file — resolved by the PO in §1a.
- One deviation: `client-pc` maps to `837781a4-…` ("Mobile Endgeräte", renamed upstream from
  "Endgeräte"); the PO-approved golden mapping is `427da6dd-…` ("IT-Systeme", ADR-0039).
- Every `targetObjectCategoryUuid` in the file exists in the BSI upstream snapshot
  (`tests/data/bsi/`, commit c3f3785; on 2026-12-05 the live `main` file was byte-identical).

## Decision
> **Amended 2026-12-21 by ADR-0063:** the example also loads SSPs, profiles and assessments; Replace resets those of the example and never deletes the user's.


### 1. Ship the PO file, aligned to the golden mapping, as a lazy chunk
`src/data/examples/community-institute-asset-workspace.json` is the PO file with `client-pc` →
`427da6dd-d744-4b2b-88b7-f0a695f21e14` (IT-Systeme), plus the three entries of §1a: **26 asset
types, 97 assets**, field-for-field identical to the golden data.

### 1a. Internal network, internet connection and staff as full assets (PO, 2026-12-05)
The PO answered the 94-vs-97 question: *"Let's make these three placeholder entries into fully
working ones with required example data so they are used on Grundschutz modeling. So 97."* The
three golden-only placeholders are now complete, in the shipped example and in the golden data:

| Asset | Type → category (uuid) | Example data (engineering choice, from `Beschreibung_Recplast.txt`) |
|---|---|---|
| N901 Internes Netz | `network-internal` → Interne Netzsegmente (`8ef347e7`, parent Netze) | LAN of both sites, coupled by leased line, 10.10.0.0/16 (in the description; `ipv4-address` holds single addresses only); `hoch` (carries the `hoch` data of the servers); Netzwerk-Verkehr; Bad Godesberg und Beuel; scanned |
| N902 Internetanschluss | `network-external` → Externe Netzanschlüsse (`a9521914`, parent Netze) | DSL uplink behind N001/N002, VPN for sales offices and mobile staff; `erhöht`; Netzwerk-Verkehr; WAN address `203.0.113.10` (RFC 5737 documentation range); provider `Telfcom` (the Community Institute Auckland telecom provider D004); Technikraum Bad Godesberg; not scanned |
| U001 Mitarbeitende (alle Standorte) | `users` → **Mitarbeitende** (`9d0465aa`, parent Nutzende) | ~500 staff: 175 Bad Godesberg, 310 Beuel, 3 per sales office; `normal`; Personaldaten; all sites |

`users` previously mapped to the root category **Nutzende** (`38125c38`), which also covers
non-employees such as external consultants. U001 is the institution's own staff, i.e. BSI
"Mitarbeitende" (child of Nutzende); through the ancestor chain it still receives every Nutzende
control plus the employee-specific ones (live GS++, 2026-12-05: 92 controls instead of 81).
Verified against the snapshot `tests/data/bsi/` (c3f3785) and the live `main` file (identical).

It is loaded with a dynamic `import()` (`src/features/assets/exampleWorkspace.ts`), so Vite emits
it as its own chunk (4.8 KB gzip) that is fetched from the app's own origin only when the button is
used; the app shell grows by ~1.8 KB gzip (button, dialog, merge logic, 12 locale keys per
language). It goes through the same `parseAssetWorkspaceJson` as an uploaded workspace file.

### 2. Button and dialog
`#/assets` shows "Beispielumgebung laden" / "Load example environment" (`assets_example_*` keys in
`de.json`/`en.json`). On an empty workspace (no assets *and* no asset types) it loads directly. If
either list is non-empty, a localized dialog (shared `<Modal>`) shows the current counts and
offers **Merge**, **Replace** and **Cancel**. A success toast reports what happened.

### 3. Identity and merge semantics (engineering choice)
Identity is the IndexedDB key: assets by `assetId`, asset types by `uuid` — so no mode can create
a duplicate (`src/models/assetWorkspaceMerge.ts`, pure).

- **Merge = add what is missing, never overwrite.** Example entries whose id is not in the
  workspace are added. An entry the user already has — identical or edited — stays exactly as it
  is. Loading twice is a no-op. Rationale: "merge" must not silently destroy user edits; a user who
  wants the pristine example has **Replace**, one click away in the same dialog.
- **Replace = the workspace becomes exactly the example.** Same as uploading the file: all other
  assets and asset types are dropped, edited example entries are reset.
- Equality ignores fields that are `undefined` or `''` (the CSV parser writes absent optional
  columns as `undefined`; the JSON format omits them).
- Duplicate ids inside the incoming data: the first occurrence wins.
- A kept user asset type keeps its own `targetObjectCategoryUuid`; example assets added next to it
  then resolve through the user's mapping. Intended: the user's taxonomy wins over the example's.
- The result is written with `replaceAssetLists` (one IndexedDB transaction, atomic). The read
  happens just before, outside that transaction; a concurrent write from a second tab in between
  would be lost (accepted: single-user, client-side app).

### 4. Observability
Every load writes one `info` record `Example asset workspace loaded` with
`decision_ids: ["ADR-0042", "ADR-0026", "ADR-0031"]` and context `mode` (`fresh` | `merge` |
`replace`), per-entity counts `{ added, updated, skipped, removed, keptUserEdits }` for assets and
asset types, resulting totals and `durationMs`. A failure writes an `error` record with the same
decision ids. Metric: `getExampleLoadStats()` — loads by mode plus failures (in-memory, label =
mode only, low-cardinality; same pattern as `getImportVersionStats()` / `getUpstreamStats()`).

### 5. Contract
TEST-ASSET-05 pins the shipped file to the golden data: every type's mapping equals
`mappings.csv`, every category uuid exists in the BSI snapshot, desktop PCs → IT-Systeme, laptops →
Mobile Endgeräte, the same ids on both sides and every type and asset field-for-field identical —
so drift on either side fails a test instead of shipping silently. TEST-BOOTSTRAP-04 runs BSI-style
generation offline over the example, the hierarchy snapshot and a verbatim Grundschutz++ excerpt
(`tests/data/bsi/grundschutz-plusplus-excerpt.json`, 16 controls @ c3f3785): 98 plans, and N901,
N902, U001 each get the controls of their category and its ancestors.

## Alternatives considered

- **Merge = example wins on conflict** (overwrite edited entries with the same id): makes "merge"
  and "replace" differ only in whether foreign entries survive, and destroys edits without
  showing them. Rejected; the counts (`keptUserEdits`) and toast tell the user what was kept.
- **Per-entry conflict dialog:** more control, but heavy for a "try it in one click" feature.
  Rejected for now; could follow if users load the example into real workspaces.
- **Ship the PO file with 94 assets as provided:** first implementation; superseded by the PO
  answer of 2026-12-05 (§1a).
- **Put the file in `public/` and `fetch()` it:** equally offline, but bypasses the bundler's
  hashing and needs a second code path; the dynamic import gives the same lazy chunk for free.

## Consequences

**Positive:** one-click demo data, offline; loading is idempotent; user edits are never lost by
merge; the example cannot drift from the PO-approved mapping without a failing test.

**Negative:** Merge keeps stale example entries the user never touched if a later app version
ships a changed example; Replace is the way to refresh. There is no in-app asset editor; "edited"
entries come from a JSON/CSV round-trip.

## References
- ADR-0026 (asset model, replace-on-upload), ADR-0031 (asset-id, workspace JSON), ADR-0039
  (`client-pc` → IT-Systeme), ADR-0012 (locale files), ADR-0002 (logging/metrics).
- Implementation: `src/data/examples/community-institute-asset-workspace.json`,
  `src/models/assetWorkspaceMerge.ts`, `src/features/assets/{exampleWorkspace.ts,store.ts,AssetsListPage.tsx}`.
- Tests: TEST-ASSET-05 (`tests/data/exampleAssetWorkspace.test.ts`), TEST-BOOTSTRAP-04
  (`tests/features/bootstrapExampleBsiModeling.test.ts`), TEST-TOC-05, TEST-ASSET-06
  (`tests/models/assetWorkspaceMerge.test.ts`), TEST-ASSET-07
  (`tests/features/assetsExampleLoad.test.tsx`), TEST-ASSET-08 (`tests/e2e/exampleEnvironment.spec.ts`).
