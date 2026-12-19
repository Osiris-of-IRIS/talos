# TALOS backlog

Each ticket is implemented on its own branch with tests first (CodeCraft), reviewed by the lead and merged by the product owner.
Every product-owner decision becomes, or amends, an ADR in the ticket that implements it ("Decided by: product owner").

Status: `[ ]` open · `[~]` in progress · `[x]` done
Effort: S / M / L

---

## High Priority

### [~] #10 BSI data model alignment
Plan approved 2026-12-19 (PO), split into four tickets. #10a is implemented, the others are open.
- [x] **#10a Catalog updates** (ADR-0055, v0.10.0): library index refreshed; update preview; controls matched by id only, no migration from the old readable ids; removed controls stay on the SSP as "No longer a requirement", greyed out like withdrawn ones and editable; stray Python wheels deleted.
- [ ] **#10b Overlay validation on import.** PO 2026-12-18: findings only warn; the overlay is loaded live from BSI with a bundled copy as fallback; only files from the BSI library or with BSI properties are checked. `language`/`keywords` stay in the TALOS namespace (PO 2026-12-18); BSI told the PO on 2026-12-19 that it will relax its namespace rule.
- [ ] **#10c Align what TALOS writes:** whole-second UTC timestamps, a document-id different from the document uuid, `label`/`alt-identifier` on profile groups.
- [ ] **#10d Propose follow-up tickets** from the BSI documentation (e.g. `config-commands`, taxonomy and scope fields, leaving withdrawn controls out of selections).

BSI published its data model documentation in https://github.com/BSI-Bund/Stand-der-Technik-Bibliothek/tree/main/documentation/datamodel and a json overlay schema in https://github.com/BSI-Bund/Stand-der-Technik-Bibliothek/tree/main/documentation/schemas. Check the documentation for things we (1) need to update in existing features and (2) suggest possible new features / enhancements to existing features based on them. (3) We should use the overlay schema for validation when importing BSI OSCAL artifacts. Make sure we always use their latest version. 

### [ ] #11 Assessment layer MVP (L, split into four tickets)
Each ticket generates from SSP + catalog or profile and adds a table editor (PO Q10). Each one consumes only compliant inputs (#3). Note that these should also feed the Management Dashboard which currently used mock data. For Assessment Plans we will also need an Assistant that helps with generating a plan, e.g. to scope an assessment to a single SSP, to an existing group of SSPs, a group of assets, to a catalog or profile (including or excluding controls inherited from nesting imports in profiles), one or more assessment-objectives or methods (from a profile or catalog that has them), assigned to a particular responsible-role, to all controls with one or more BSI action_words (e.g. to check all continous monitoring controls which have "überprüfen") or to all implementations of a particular component-definition. 
- [ ] #11a Assessment Plan
- [ ] #11b Assessment Results
- [ ] #11c POA&M (ordering by effort and required/related links)
- [ ] #11d Assessment-state dashboard tile (C.3)

### [ ] #12 Mapping collections, read-only (M)
- **Scope:** ISO 27001 → GS++ and IT-GS 2023 → GS++.
- **Until then:** a clear, localized "not supported" message on upload.
- **PO decisions:** Q11.

## Medium Priority
- [ ] automatically creating SSP groups: When using the SSP bootstrap assistant, automatically create or idempotently update fitting SSP groups:
    (1) for NIST-style, create one group named after the catalog or profile attached and put all SSPs into that. then create a group per asset type and put all SSPs created or updated that are assigned to an asset with that asset type into the group.
    (2) for BSI-style, create one group per asset type and put all SSPs created or updated that are assigned to an asset with that asset type into the group. then create a group per target object root category (IT-Systeme, Anwendungen, etc.) and put all SSPs assigned to assets with that root into that group.
- [ ] **Cull ADR mentions from the frontend (S).** Accepted 2026-12-13 (PO), decision recorded in ADR-0052. Users should only see explanations, never decision-record ids. Scope found on 2026-12-13: 12 strings (6 per language) in `src/locales/{en,de}.json` — `md_links_hint` ("— ADR-0015") and the five `compliance_reason_creator_*` messages ("(warning, ADR-0019)"); no component renders an ADR id from code. Acceptance: (1) those texts explain instead of citing (e.g. "No creator assigned (warning). Assign a responsible party to the 'creator' role so readers know who is accountable for this document."; links hint: "external URLs are stored as back-matter resources and referenced from here"); (2) a guard test fails on `ADR-\d{4}`, `TEST-[A-Z]` or ticket ids (`T-\d{3}`) in the locale files and in rendered UI text (labels, `title`, `aria-*`, placeholders); (3) ADR-0052 joins `adr_coverage_required` with that test; (4) existing tests that assert the old wording are updated (`tests/shared/complianceMessages.test.ts`, `tests/features/componentDefinitions.test.tsx`, `tests/features/exportCompliance.test.tsx`, `tests/features/ssps.test.tsx`).
- [ ] **Capability editor for component-definitions (S–M).** Accepted 2026-12-13. Edit `capabilities` (name, description, incorporates-components, control-implementations) on the editor's Capabilities tab, which is read-only today (ADR-0047 §7).
- [ ] **Cover the rest of OSCAL alters in the Modify editor (S).** Accepted 2026-12-13. Removes by item name / namespace; adds with params, props, links and title (kept read-only today, ADR-0047 §6).
- [ ] **Owner action: protect `main`.** Require the CI checks Static, Unit, E2E and Build (GitHub → Settings → Branches; ADR-0048 §4).
- [x] **Parameters (L).** **Done** (ADR-0051; PR A v0.4.0 rendering, PR B v0.5.0 SSP editing; PO answers 2026-12-13 Q1–Q7, full OSCAL support): full statements with items and markup; param precedence by-component → requirement → param values (catalog/profile) → choices (nested params) → label; constraints and guidelines; SSP by-components set open params (dropdown / checkboxes / text), profile values read-only; out-of-range values are a compliance warning; SSP read page shows each by-component's statement. TEST-PARAM-01/02, TEST-SSPPARAM-01/02, TEST-SSPPARAM-E2E-01.
- [ ] Reuse the validator's rules (M). TALOS's open "metaschema constraints" item overlaps BSIs published checks (allowed prop names, id uniqueness, released oscal-version). A shared rule file, or running the same checks in a Web Worker, avoids two tools disagreeing on what is valid.



## Backlog / Tech Debt

### [ ] #13 Tailoring by BSI attributes (M)
- **Scope:** filter profile tailoring by Grundschutz++ `sec_level` and the Threats, with modal verb (MUSS/SOLLTE/KANN) and effort as secondary filters.
- **PO decisions:** Q9.

### [ ] #14 Assistant entry step and required remarks (S–M)
- **Scope:**
  - One entry step routes the user to the right assistant (B.1).
  - `metadata.remarks` is required where the mission statement asks for it.

- [ ] Show what changed in a newer published version (M), from ADR-0046. **Mostly done with #10a (ADR-0055):** the version dialog previews the changes; open: a preview before choosing to load, and the old and new wording side by side. Before "Update from the library" (or adopting a newer version), show what differs between the workspace copy and the library version: controls added, removed or retitled, and changed parameters; for profiles, changed selections. Lets the user judge the update before the ADR-0043 dialog replaces the content. Needs the library document loaded (cached, ADR-0039); compare by control id/label (ADR-0016).
- [ ] Assessment layer from OSCAL assessment objectives and methods (M, with todo #11). OSCAL controls can carry assessment-objective and assessment-method parts. An assessment-plan generator can take its test steps from them instead of free text.

### Smaller items

- [ ] **Gate tests G2c/G2d (S).** "Apply to…" propagation and by-component prefill are gated (ADR-0040 §6) but only code-reviewed; add dedicated tests.
- [ ] **Localization sweep (S–M).** Move every remaining hard-coded user-facing string into `src/locales/de.json` / `en.json`, and add a harness check that fails on new ones. Known strings:
  - the store's type-mismatch message;
  - the `fileIo` errors (invalid JSON, missing uuid/title);
  - the library loader's "not supported", type-mismatch and offline warnings;
  - the bootstrap generator warnings (incl. the new ADR-0053 ones: empty category, no untagged controls, unresolved profile);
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
  - [x] **#8 resolver:** use `sameDocument` / `documentIdKey` from `src/models/artifactIdentity.ts` for back-matter document-ids. **Done** with ADR-0054 (`documentIdKey`).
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
  - [x] **Import-profile resolution after #8 (S).** **Done** with ADR-0054 §5: `library` and `ambiguous` added, both non-compliant; `external` unchanged.

---

## Product-owner decisions not yet recorded in an ADR

| Date | Topic | Decision | ADR goes with |
|------|-------|----------|---------------|
| 2026-11-16 | Tailoring | `sec_level` + CIA levels first; modal verb + effort secondary | #9 |
| 2026-11-16 | Assessment MVP | Generator + table editor | #11 |
| 2026-11-16 | Mapping collections | Read-only, after assessment MVP; "not supported" message until then | #12 |
| 2026-11-18 | BSI 1.1.x version warning | Show on every adopt, like uploads | (implemented in #2) |
| 2026-11-16 | Localization | All user-facing text from the central de/en files | Localization sweep |
