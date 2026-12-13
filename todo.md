# TALOS backlog

Each ticket is implemented on its own branch with tests first (CodeCraft), reviewed by the lead and merged by the product owner.
Every product-owner decision becomes, or amends, an ADR in the ticket that implements it ("Decided by: product owner").

Status: `[ ]` open · `[~]` in progress · `[x]` done
Effort: S / M / L

---

## High Priority
- [x] Show the control label, not the id (S): When catalog controls carry a positional label prop (e.g. GC.1.2) the id is technical. Create a helper used everywhere controls are shown: It shows the label and id on hover. If no label is present, the id is shown. **Done** (branch `feat/control-label`, ADR-0016 amendment 2026-12-12, PO answers 2026-12-12: id stays the field value, native tooltip, class-less label first, old and new BSI content both work): label rule in `getControlLabel` (OSCAL-namespace, non-blank, class-less first); `<ControlRef>` (label, `id:`/`referenced as:` on hover, localized "not found") in the SSP editor rows and the unresolved fallbacks of the SSP, component-definition and profile detail pages; assistant aria uses the label; source guard. TEST-CTRL-03, TEST-CTRL-04. Follow-ups done on the same branch (PO, 2026-12-12): the control-id typeahead offers each control once (ADR-0021 amendment); "Apply to…" skip reasons are localized codes naming the control by its label (ADR-0037 amendment, TEST-SGRP-03).
- [x] Language and keywords (S). Read language to show a note when a document's language differs from the UI's, and offer the artifacts metadata.keywords as a filter in the library browser. **Done** (branch `feat/language-keywords`, ADR-0045, PO answers 2026-12-12: TALOS namespace replaces foreign copies on export, one prop per keyword, primary-subtag comparison, editor fields, any-match filter, index regenerated): BSI's `language`/`keywords` metadata props read in any namespace (`src/models/documentProps.ts`), written in the TALOS namespace by the metadata editor and every export; `<LanguageNote>` on SSP/profile/component-definition detail pages, catalog list and library; library keyword filter; index generator records both (index regenerated @ 685defc, adds Webserver). TEST-DOCPROPS-01, TEST-DOCPROPS-02, TEST-LIB-08.

## Medium Priority
- [x] Keep the document-id when adopting, and detect new versions (M). Adopting OSCAL artifacts today makes a copy with a new uuid. Keep the source's document-ids entry, as a link to the source or as a second document-id, and compare version / last-modified with the library index, so a user sees "a newer version of this catalog/profile is published". Match document-ids by identifier, whatever the scheme. BSI uses the RFC 9562 scheme for new content, TALOS should use the same in its own artifacts. **Done** (branch `feat/document-versions`, ADR-0046, PO answers 2026-12-13): adopt already kept BSI's document-id (ADR-0043), no source link added; document-ids match by identifier whatever the scheme; TALOS writes RFC 9562 ids (old TALOS-scheme ids kept, never veto); index records document-ids/version/last-modified; "newer version published" badge on lists, note + "Update from the library" on detail pages, workspace status in the library; read-only identity line on detail pages. TEST-PUBVER-01/02, TEST-IDENT-01/02, TEST-LIB-08.
- [ ] Parameters (L). Render param inserts ({{ insert: param, … }}) in statements using a reusable statement helper that also renders OSCAL markup of the statement, honour the profile's set-parameters and constraints, and let an SSP's by-component set the remaining values from the select choices. Without this, BSI's tailored requirements read as placeholders in TALOS. Support OSCAL features of a paran, including nested params (a choice that inserts another param).
- [ ] Reuse the validator's rules (M). TALOS's open "metaschema constraints" item overlaps BSIs published checks (allowed prop names, id uniqueness, released oscal-version). A shared rule file, or running the same checks in a Web Worker, avoids two tools disagreeing on what is valid.

### [x] #6 Native OSCAL implementation-status and namespaced TALOS props (M)
- **Scope:**
  - Store implementation status in OSCAL's native `implementation-status` field instead of a custom prop.
  - Move every TALOS-specific prop (`source-*`, `bootstrap-source`, `groups`, …) into a TALOS namespace.
  - No backward-compatible reading of the old form; we're still in development.
- **PO decisions:** Q5.
- **Namespace URI (PO, 2026-11-18):** `https://osiris-of-iris.github.io/talos/ns`.
- **ADRs:** new ADR.
- **Done** (branch `feat/native-status-namespace`, ADR-0044, PO answers 2026-12-07: names unchanged, status remarks editable, no warning for old-form data, metaschema constraints stay a separate ticket, nothing to migrate): by-components use OSCAL's native `implementation-status` (state + remarks, editor and detail page); the five TALOS props carry the TALOS `ns` via `src/models/talosProps.ts`, readers ignore un-namespaced ones; a source guard keeps the names in that module. TEST-NS-01, TEST-NS-02.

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
  - Resolve back-matter resources by their document-id against the library index first, then by rlinks relative to the library. It works for the library on GitHub as well as offline.
- **PO decisions:** Q8.

## Backlog / Tech Debt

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

- [ ] Show what changed in a newer published version (M), from ADR-0046. Before "Update from the library" (or adopting a newer version), show what differs between the workspace copy and the library version: controls added, removed or retitled, and changed parameters; for profiles, changed selections. Lets the user judge the update before the ADR-0043 dialog replaces the content. Needs the library document loaded (cached, ADR-0039); compare by control id/label (ADR-0016).
- [ ] Assessment layer from OSCAL assessment objectives and methods (M, with todo #11). OSCAL controls can carry assessment-objective and assessment-method parts. An assessment-plan generator can take its test steps from them instead of free text.

### Smaller items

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
  - [x] **Show a document's identity (S).** `metadata.document-ids` is preserved but not shown or editable anywhere (the metadata editor has no field for it); a read-only line on detail pages would explain why two entries are "the same document". **Done** with ADR-0046 (read-only line on profile, component-definition and SSP detail pages).
  - [ ] **Future bulk/zip upload must use `importWithIdentity` (note).** There is no bulk upload today (ADR-0027 is download only); ADR-0043 §7 and conventions.md say so.
  - [ ] **#8 resolver:** use `sameDocument` / `documentIdKey` from `src/models/artifactIdentity.ts` for back-matter document-ids.
- [ ] **Asset editing (S–M), from #4.** There is no in-app editor for single assets; edits need a JSON/CSV round-trip. If added, ADR-0042's merge rule (keep the user's entry) applies unchanged.
- [ ] **Follow-ups from #3 (ADR-0040):**
  - [ ] **OSCAL metaschema constraints (M–L).** The compliance check is JSON-schema only. Allowed values with `allow-other="no"` (TALOS props now carry `ns` since #6 / ADR-0044, so they are out of scope here), cardinality rules (`by-component` for a `this-system` component) and cross-reference checks are not validated.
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
| 2026-11-16 | Bootstrap re-run | Ask: create from scratch or update existing SSPs | #7 |
| 2026-11-16 | Bootstrap profile | BSI-style generates per-category profiles; NIST-style picks a profile | #7 |
| 2026-11-16 | Portable references | Yes | #8 |
| 2026-11-16 | Tailoring | `sec_level` + CIA levels first; modal verb + effort secondary | #9 |
| 2026-11-16 | Assessment MVP | Generator + table editor | #11 |
| 2026-11-16 | Mapping collections | Read-only, after assessment MVP; "not supported" message until then | #12 |
| 2026-11-18 | BSI 1.1.x version warning | Show on every adopt, like uploads | (implemented in #2) |
| 2026-11-16 | Localization | All user-facing text from the central de/en files | Localization sweep |
