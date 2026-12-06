# TALOS backlog

Each ticket is implemented on its own branch with tests first (CodeCraft), reviewed by the lead and merged by the product owner.
Every product-owner decision becomes, or amends, an ADR in the ticket that implements it ("Decided by: product owner").

Status: `[ ]` open · `[~]` in progress · `[x]` done
Effort: S / M / L

---

## Done

- [x] **#1 Repair BSI library integration after the upstream layout change.** PR #1, ADR-0039.
- [x] **#2 OSCAL 1.2.3: authoring/export bump, 1.2.x import policy, new component types.** PR #2, ADR-0007 amended.
- [x] **#3 Schema-valid export and schema check.** Branch `feat/schema-valid-export`, ADR-0040 (amends ADR-0003/0007/0018/0019). NIST 1.2.3 schemas vendored and compiled at build time; validate on export with draft download naming every non-compliant field; compliance gate at every workflow-input consumption point (G1–G8); valid by construction; `$schema` in exports.
- [x] **#3b User settings module + PO adjustments to ADR-0040 (2026-12-05).** Branch `feat/user-settings`, ADR-0041 (new), ADR-0040/0019/0023 amended (ADR-0012/0020/0033 notes). Settings are their own module (typed, versioned v1 with v0 migration, validated, live, downloadable/uploadable JSON incl. the creator); language, theme (was localStorage) and the default creator consolidated. A missing creator no longer blocks downloads — since the PO decision of 2026-12-06 it is a warning only (listed everywhere, never non-compliant, never a gate block); drafts are named `-draft.json`; SSPs with an empty or unresolved import-profile are non-compliant; new SSPs get a `this-system` component (setting, default on).

---

## Next, in priority order

### [x] #4 Example environment button on the assets page (S)
- **Value:** try TALOS in one click, without preparing your own asset list.
- **Scope:**
  - A button on `#/assets` ("Beispielumgebung laden" / "Load example environment") loads the RecPlast example asset workspace. The JSON was provided by the PO on 2026-11-18 (23 asset types, 94 assets) in the existing asset-workspace JSON format; after the PO answer of 2026-12-05 it ships with 26 types and 97 assets.
  - Ship the file with the app; no network needed. Labels come from `de.json`/`en.json`.
  - If the workspace already has assets, ask whether to replace or merge them. Loading twice must not duplicate anything.
- **Note:** in the provided file, `client-pc` still maps to `837781a4` ("Mobile Endgeräte"). The approved golden data maps desktop PCs to "IT-Systeme" (`427da6dd`, ADR-0039). Align the shipped example with the golden data.
- **Done** (branch `feat/example-environment`, ADR-0042): the PO file ships as a lazy chunk (`src/data/examples/recplast-asset-workspace.json`, 5.2 KB gzip) with `client-pc` → IT-Systeme. Empty workspace: loads directly. Otherwise a localized dialog offers Merge (adds missing asset-ids / asset-type uuids, keeps every existing entry, edited ones included), Replace (exactly the example) or Cancel. Loading twice never duplicates. Structured log with decision_ids and counts, plus `getExampleLoadStats()`. TEST-ASSET-05…08, TEST-BOOTSTRAP-04; TEST-ASSET-05 keeps the example field-for-field identical to the golden data and checks every category uuid against the BSI snapshot. Manual run (live BSI `main`, 2026-12-05): BSI-style bootstrap on the example gives 98 SSPs (ISMS + 97 assets); N901 gets 37 controls, N902 50, U001 92; desktop-PC SSPs carry 95 controls and none of the 15 "Mobile Endgeräte" controls; laptops carry 110.
- **PO answer (2026-12-05):** "Let's make these three placeholder entries into fully working ones with required example data so they are used on Grundschutz modeling. So 97." Done: `N901` Internes Netz (→ Interne Netzsegmente), `N902` Internetanschluss (→ Externe Netzanschlüsse) and `U001` Mitarbeitende (→ **Mitarbeitende** `9d0465aa`, was Nutzende `38125c38`; employees are Mitarbeitende, and the chain still includes Nutzende) now carry description, protection need, information types, location (and provider/WAN address for the internet connection), in the shipped example and the golden data alike (ADR-0042 §1a).

### [x] #5 One catalog per identity: idempotent import and adopt (M)
- **Value:** loading the same catalog again, from the BSI library or by upload, leaves exactly one catalog in the working tree instead of duplicates.
- **Today:** library adopt (`adoptLibraryArtifact`) and upload (`createArtifactStore`) both assign a fresh uuid every time, so each load adds a copy.
- **Scope:**
  - Identify a catalog by a stable identifier. Use `metadata.document-ids`, which OSCAL keeps the same across versions of one document. Fall back to the document uuid, then to the library path, when no document-id exists.
  - Same document and same version: keep the existing catalog and tell the user it is already loaded.
  - Same document, different version: offer to update the existing catalog in place, keeping its TALOS id so profiles and SSPs that reference it stay intact. Keep the previous version only if the user asks for it.
  - When TALOS creates or adopts a catalog without a document-id, it adds a stable one.
  - Apply the same rule to profiles and component-definitions where it fits.
- **Depends on / relates to:** #8 portable references (the resolver should use the same document-id).
- **ADRs:** new ADR (artifact identity and versioning).
- **Done** (branch `feat/artifact-identity`, ADR-0043, amends ADR-0005 and the upload uuid-collision rule): one import path for upload and library adopt (`importWithIdentity`), per artifact type, for catalogs, profiles, component-definitions **and SSPs**. Identity = any shared `metadata.document-ids` entry (scheme + identifier), else the document uuid (incl. the uuids a record was loaded from), else the BSI library path; publisher document-ids are authoritative. Same version = `version` + exact `last-modified` instant. Same document + version → nothing written, localized "already loaded"; another version → localized dialog: update in place (recommended, focused; keeps the TALOS id, references stay intact) / keep both / cancel (older file flagged); several matches → never updated, only "add as separate entry" or cancel. TALOS writes a document-id (`https://osiris-of-iris.github.io/talos/ns/document-id`, identifier = a uuid) on everything it creates and on uploads/adopts without one; schema-valid, survives export/re-import. Pre-existing duplicates are not migrated: list badge "version X — same document as …". Structured log `Artifact identity decision` (decision_ids ADR-0043) + `getIdentityImportStats()`. Identity helpers exported for #8. Found on live BSI: the GS++ catalog and GS++ profile share one document-id (hence per-type identity). TEST-IDENT-01…04; mutation check 11/11 killed.

### [ ] #6 Native OSCAL implementation-status and namespaced TALOS props (M)
- **Scope:**
  - Store implementation status in OSCAL's native `implementation-status` field instead of a custom prop.
  - Move every TALOS-specific prop (`source-*`, `bootstrap-source`, `groups`, …) into a TALOS namespace.
  - No backward-compatible reading of the old form; we're still in development.
- **PO decisions:** Q5.
- **Namespace URI (PO, 2026-11-18):** `https://osiris-of-iris.github.io/talos/ns`.
- **ADRs:** new ADR.

### [ ] #7 Bootstrap: real baseline and safe re-runs (M)
- **Scope:**
  - BSI-style bootstrap generates per-category profiles and sets `import-profile`. NIST-style bootstrap requires the user to pick a profile.
  - When SSPs already exist, ask the user whether to create them from scratch or update the existing ones. Update keeps hand-entered statuses and remarks (merge by control-id) and updates `last-modified`.
- **PO decisions:** Q6, Q7.
- **ADRs:** new ADR, superseding ADR-0026 §7.

### [ ] #8 Portable references (M)
- **Scope:**
  - Exported back-matter resources carry `rlinks` and `document-ids`, so profile → catalog and SSP → profile references resolve outside TALOS.
  - The resolver uses rlinks and document-ids, so BSI's own profiles resolve too.
- **PO decisions:** Q8.

### [ ] #9 Tailoring by BSI attributes (M)
- **Scope:** filter profile tailoring by Grundschutz++ `sec_level` and the CIA protection levels, with modal verb (MUSS/SOLLTE/KANN) and effort as secondary filters.
- **PO decisions:** Q9.

### [ ] #10 Assistant entry step and required remarks (S–M)
- **Scope:**
  - One entry step routes the user to the right assistant (B.1).
  - `metadata.remarks` is required where the mission statement asks for it.

### [ ] #11 Assessment layer MVP (L, split into four tickets)
Each ticket generates from SSP + catalog and adds a table editor (PO Q10). Each one consumes only compliant inputs (#3).
- [ ] #11a Assessment Plan
- [ ] #11b Assessment Results
- [ ] #11c POA&M (ordering by effort and required/related links)
- [ ] #11d Assessment-state dashboard tile (C.3)

### [ ] #12 Mapping collections, read-only (M)
- **Scope:** ISO 27001 → GS++ and IT-GS 2023 → GS++.
- **Until then:** a clear, localized "not supported" message on upload.
- **PO decisions:** Q11.

---

## Follow-ups and smaller items

- [ ] **Gate tests G2c/G2d (S).** "Apply to…" propagation and by-component prefill are gated (ADR-0040 §6) but only code-reviewed; add dedicated tests.
- [ ] **Localization sweep (S–M).** Move every remaining hard-coded user-facing string into `src/locales/de.json` / `en.json`, and add a harness check that fails on new ones. Known strings:
  - the store's type-mismatch message;
  - the `fileIo` errors (invalid JSON, missing uuid/title);
  - the library loader's "not supported", type-mismatch and offline warnings;
  - the bootstrap generator warnings;
  - the mapping-collection upload error.
  - (done in #3: the ADR-0019 creator problems in the metadata editor and on export are now localized.)
- [ ] **Library cache freshness (S).** Re-check cached library files against BSI on adopt with a conditional GET (ETag). PO-approved, ADR-0039.
- [ ] **Weekly drift check (S).** A scheduled GitHub Actions job runs `npm run check:library -- --json`. It only reports and never blocks a deploy. PO-approved, ADR-0039.
- [ ] **Unknown-category warning in the Profile Assistant picker (S).** Today only the bootstrap warns.
- [ ] **Index generator API mode (S).** Run `tools/gen-library-index.mjs` in its GitHub Trees API mode once with a token; only `--clone` mode is verified.
- [ ] **`tests/tests.yaml` cleanup (S).** TEST-MODEL-01 has duplicate `type`/`runner` keys.
- [ ] **Low priority (S).** Detail pages show "exports as 1.2.3" next to an older stored `oscal-version`.
- [x] **Bootstrap: generate before the category hierarchy has loaded (S).** Found in #4's manual run: the bootstrap page fetches the BSI target-object categories on mount, but "Generate" was enabled before they arrived; an early click created only the ISMS SSP, skipped every asset and warned that *all* catalog categories were "not in the current BSI hierarchy". **Done** (branch `feat/artifact-identity`, ADR-0026 amendment 2026-12-06): NIST/BSI-style Generate is disabled with a localized loading note until the hierarchy has loaded; a load failure shows the localized upstream error (ADR-0039) inline with a retry and keeps Generate disabled; Single System (no categories) never waits. TEST-BOOTSTRAP-05.
- [ ] **Follow-ups from #5 (ADR-0043):**
  - [ ] **Conflict: choose the record to update (S).** Today a conflict (several stored entries match, none the same version) only offers "add as a separate entry" or cancel; the user deletes extras and reloads. A radio list "update this one" would save a step.
  - [ ] **Warn before overwriting TALOS edits (S).** Update in place replaces the whole content; for editable types (profiles, component-definitions, SSPs) the dialog could say "edited in TALOS since it was loaded" (e.g. `updatedAt` after the last import) and recommend "keep both" then.
  - [ ] **Show a document's identity (S).** `metadata.document-ids` is preserved but not shown or editable anywhere (the metadata editor has no field for it); a read-only line on detail pages would explain why two entries are "the same document".
  - [ ] **Future bulk/zip upload must use `importWithIdentity` (note).** There is no bulk upload today (ADR-0027 is download only); ADR-0043 §7 and conventions.md say so.
  - [ ] **#8 resolver:** use `sameDocument` / `documentIdKey` from `src/models/artifactIdentity.ts` for back-matter document-ids.
- [ ] **Asset editing (S–M), from #4.** There is no in-app editor for single assets; edits need a JSON/CSV round-trip. If added, ADR-0042's merge rule (keep the user's entry) applies unchanged.
- [ ] **Follow-ups from #3 (ADR-0040):**
  - [ ] **OSCAL metaschema constraints (M–L).** The compliance check is JSON-schema only. Allowed values with `allow-other="no"` (e.g. TALOS props without `ns`, fixed by #6), cardinality rules (`by-component` for a `this-system` component) and cross-reference checks are not validated.
  - [ ] **Transitive compliance gate (S).** A compliant profile is accepted as an SSP baseline even when a catalog it resolves through is not compliant; gate the resolved chain, not only the picked artifact.
  - [x] **`this-system` component default (S).** Decided by the PO on 2026-12-05 and done in #3b (setting, default on; ADR-0023 amendment).
  - [ ] **Assessment-layer schemas (#11).** Bundle the AP/AR/POA&M schemas with #11a–c; SSP → AP is a new consumption point (`useGatedSelection`).
  - [ ] **Entity-search re-open (S).** After picking a result, typing into the still-focused `<EntitySearchField>` does not reopen the result list until it is blurred and focused again (found while testing the gate).
  - [ ] **Validation in a Web Worker (S), only if needed.** Large catalogs build their export document on the main thread (see docs/performance.md).
  - [ ] **Catalog fix path (S).** Non-compliant catalogs cannot be edited in TALOS; consider a minimal metadata editor (e.g. `last-modified`, `version`) so imported catalogs can be made compliant without leaving TALOS.
- [ ] **Follow-ups from #3b (ADR-0041, ADR-0040 §1a):**
  - [x] **Creator for third-party content.** Decided by the PO on 2026-12-06: a missing creator is a warning only (listed, never non-compliant, never a gate block, any type); done on `feat/user-settings` (ADR-0040/0019 amendments).
  - [ ] **Wording "OSCAL-compliant" (S).** Since the creator became a warning, only an SSP whose sole problem is its import-profile is labelled "not OSCAL-compliant" while being schema-valid; consider "not compliant" / "not TALOS-compliant" in the badge, gate marker and upload toast.
  - [ ] **Settings persistence race (S).** A setting changed and the tab closed within a few milliseconds may not reach IndexedDB (the change applies in memory first); acceptable today, revisit if settings grow.
  - [ ] **Import-profile resolution after #8 (S).** #8 may tighten what counts as a resolved external import-profile (ADR-0040 §1a table).

---

## Product-owner decisions not yet recorded in an ADR

| Date | Topic | Decision | ADR goes with |
|------|-------|----------|---------------|
| 2026-11-16 | implementation-status | Native OSCAL field, TALOS namespace for props, no old form | #6 |
| 2026-11-18 | TALOS namespace URI | `https://osiris-of-iris.github.io/talos/ns` | #6 |
| 2026-11-16 | Bootstrap re-run | Ask: create from scratch or update existing SSPs | #7 |
| 2026-11-16 | Bootstrap profile | BSI-style generates per-category profiles; NIST-style picks a profile | #7 |
| 2026-11-16 | Portable references | Yes | #8 |
| 2026-11-16 | Tailoring | `sec_level` + CIA levels first; modal verb + effort secondary | #9 |
| 2026-11-16 | Assessment MVP | Generator + table editor | #11 |
| 2026-11-16 | Mapping collections | Read-only, after assessment MVP; "not supported" message until then | #12 |
| 2026-11-18 | BSI 1.1.x version warning | Show on every adopt, like uploads | (implemented in #2) |
| 2026-11-16 | Localization | All user-facing text from the central de/en files | Localization sweep |
