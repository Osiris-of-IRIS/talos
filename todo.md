# TALOS backlog

Each ticket is implemented on its own branch with tests first (CodeCraft), reviewed by the lead and merged by the product owner.
Every product-owner decision becomes, or amends, an ADR in the ticket that implements it ("Decided by: product owner").

Status: `[ ]` open · `[~]` in progress · `[x]` done
Effort: S / M / L

---

## High Priority

**Beautification** (accepted 2026-12-22, PO; in this order). The starchart (ADR-0075) sets the standard: the picture itself answers a question.
For all: tokens of ADR-0010/0020 in both themes, readable without colour alone, `prefers-reduced-motion`, size budget (ADR-0074). Animation only
in the ring and the starchart; editors and long tables stay calm. Check the dark theme and narrow windows first: the ideas come from the light desktop view.

- [x] **1. Dashboard: "the guardian's watch" (M–L).** **Done** (ADR-0076, v0.33.0): ring of up to 24 SSPs, above that by SSP group; four figures;
  PNG export; readable chart tooltips in the dark theme; sidebar closed at the start in narrow windows. TEST-DASH-08…11.
- [x] **2. List pages: one row design (S–M).** **Done** (ADR-0077, v0.34.0): one page and row for the eight document lists, with progress, status,
  last change and a menu; deleting asks first; no page is wider than a phone. TEST-LIST-01…03.
- [x] **3. SSP page: the state first (M).** **Done** (ADR-0078, v0.35.0): ring, figures and key facts on top, status labels, filter by status;
  technical ids of all document types in the Metadata tab. TEST-SSPSTATE-01…03. Follow-ups done in v0.36.0 (ADR-0079): one count of
  applicable controls, lists of one SSP, tables that fit a phone, E2E of the catalog import.
- [x] **4. Catalog page (S).** **Done** (ADR-0080, v0.37.0): star clusters with the number of controls, BSI's practices in the colour of their
  type, also in the starchart; the starchart opens from catalog and profile pages. TEST-CATSTAR-01…04.
- [x] **5. Homepage (L).** **Done** (ADR-0081, v0.38.0): the workflow in three steps, the state of the SSPs, a setting between them; the
  example fetches its BSI documents; the environment as a zip. TEST-HOME-01/02, TEST-LAND-01…04, TEST-ENV-01…03.
- [x] **6. Finishing touches (L).** **Done** (ADR-0082, v0.39.0): one set of line icons, one look for form and file fields, the sidebar as a
  rail of icons and as a menu on phones. TEST-ICON-01, TEST-FIELD-01, TEST-POLISH-E2E-01.

- [x] **One word for one thing, one ADR for symbols (M).** **Done** (ADR-0083, ADR-0011, v0.40.0): glossary and references in the language
  files with guards; actions of the homepage name the OSCAL document. TEST-TERMS-01, TEST-ICON-01.

**Follow-ups from the finishing touches** (ADR-0082; accepted 2026-12-23, PO):

- [x] **Tabs on phones (S).** **Done** (ADR-0047 §9, v0.41.0): one row that can be swiped, the open tab in view. TEST-TABS-01, TEST-LIST-03.
- [x] **Asset table on phones (S).** **Done** (ADR-0079 §4, v0.41.0): blocks with their own "Select all". TEST-TABLE-01, TEST-LIST-03.
- [x] **More OSCAL background (S–M).** **Done** (ADR-0084, v0.41.0): every document, tab and assistant and nine fields explained. TEST-EXPERT-02/03.

**Follow-ups from the dashboard ring** (ADR-0076; accepted 2026-12-22, PO):

- [x] **Similar long names in the ring (S).** **Done** (ADR-0076 §3, v0.41.0): shortened in the middle. TEST-SHORTEN-01, TEST-DASH-10.
- [x] **Sidebar on phones (S).** **Done** with ADR-0082.
- [x] **Keyboard focus after opening a group in the ring (S).** **Done** (ADR-0076 §6, v0.41.0): it was lost; it now stays in the ring, there and back. TEST-DASH-10/11.

**Follow-ups from v0.41.0** (ADR-0076, ADR-0082, ADR-0084; accepted 2026-12-23, PO):

- [x] **Focus after the browser's "back" in the ring (S).** **Done** (ADR-0076 §6, v0.49.0): "back" and "forward". TEST-DASH-10/11.
- [x] **Names that differ only in the middle (S).** **Done** (ADR-0076 §3, v0.49.0): they keep the part that differs. TEST-SHORTEN-01, TEST-DASH-10.
- [x] **Field hints outside `<Field>` (S).** **Done** (ADR-0082 §2, v0.49.0): connected; the address field of "Resolve…" has a name. TEST-FIELD-02.
- [x] **React version in the docs (S).** **Done** (v0.49.0).

## Medium Priority
- [x] **Starchart.** **Done** (ADR-0075, v0.32.0): catalogs and profiles as galaxies, mappings and links between controls, from the mapping list and a mapping's page; PNG export. TEST-STAR-01…06.
- [x] **Example organization renamed (S).** **Done** (ADR-0042, v0.42.0; PO 2026-12-23): RECPLAST is the name of BSI's own example; ours is the Community Institute Auckland.
- [x] **Automatic SSP groups (M).** **Done** (ADR-0087, v0.42.0): BSI-style by top category, NIST-style by profile, asset types within; re-runs keep what the user changed; the example has them too. TEST-BOOTSTRAP-13.
- [x] **Profile assistant (S).** **Done** (ADR-0086, v0.42.0): aligned fields, scope in one group, "(optional)", the button names what is missing. TEST-PROF-06.
- [x] **Architecture view (L).** **Done** (ADR-0091, v0.44.0): relations of assets, buildings with what is in them, state of the SSPs, what depends on an asset, where data is. TEST-ARCH-01/02.
- [x] **Browser notifications (S–M).** **Done** (ADR-0090, v0.44.0): new release and overdue POA&M items, each once, opt-in. TEST-NOTIFY-01.
- [x] **AI clients (L).** **Done** (ADR-0092, v0.45.0): Claude Code and Codex through a companion, Ollama directly; search, read, propose changes, plans, results and POA&Ms. No deleting. TEST-AUTO-01…05.
- [x] **FAQ (S–M).** **Done** (ADR-0093, v0.46.0): 25 questions in six categories, search, five hints. TEST-FAQ-01.
- [x] **Assessment tools (L).** **Done** (ADR-0092, v0.45.0): results over HTTP or as a file. TEST-AUTO-01/02/05.
- [x] **KERN language (M).** **Done** (ADR-0085, v0.42.0): plain German with a guard test, people without a gender; English in spirit. TEST-LANG-01.

**Follow-ups from v0.46.0** (ADR-0093; accepted 2026-12-23, PO):

- [x] **Ask the browser to keep TALOS data permanently (S).** **Done** (ADR-0094, v0.47.0): quietly at the start, in Firefox on a click; state beside the backup. TEST-PERSIST-01/02.
- [x] **The FAQ in the search of the sidebar (S).** **Done** (ADR-0093 §6, v0.47.0): up to three questions below the documents. TEST-SEARCH-03.

**Follow-ups from v0.44.0** (ADR-0091; accepted 2026-12-23, PO):

- [ ] **Departments as staff groups in the example (S).** Today there is only "Mitarbeitende (alle Standorte)". BSI's description says who uses which application; the
  number of assets (97) is written in texts and tests.
- [ ] **The architecture view as PNG (S–M).** Like ring and starchart; it is made of page elements, so it needs a drawing of its own.

**Follow-ups from v0.42.0** (accepted 2026-12-23, PO):

- [x] **Required and optional fields in the component-definition assistant (S).** **Done** (ADR-0086 §6, v0.49.0): remarks are new. TEST-CDA-01.
- [x] **Bootstrap warnings in the language files (S).** **Done** (ADR-0095, v0.50.0). TEST-MSG-01.

**Reports of users about the companion** (accepted 2026-12-24, PO):

- [x] **Claude Code found TALOS in one folder only (S).** **Done** (ADR-0092 §18, v0.51.0, companion 1.0.1). TEST-AUTO-01.
- [x] **Where to check what an AI proposes (M).** **Done** (ADR-0092 §17, v0.51.0): requirement, preview, FAQ, and the AI names the place. TEST-AUTO-05.

**Follow-ups from v0.53.0** (ADR-0097, ADR-0035; accepted 2026-12-24, PO):

- [x] **The dashboard on phones (S).** **Done** (ADR-0079 §5, v0.54.0): all five tables. TEST-DASH-06, TEST-MAPUSE-05.
- [x] **Filter the controls of an SSP by threat (S–M).** **Done** (ADR-0097 §10a, ADR-0035 §4b, v0.54.0): by all attributes, linked from Risk Coverage. TEST-ATTR-04.
- [x] **Build the tooltip of a control only when it is shown (S–M).** **Done** (ADR-0016 §4, v0.54.0): long lists open in half the time. TEST-CTRL-02.
- [x] **Prerequisites and exclude lists (S).** **Done** (ADR-0097 §13, v0.54.0). TEST-PREREQ-01/02.
- [x] **Bug: Risk Coverage missed controls named by alt-identifier (S).** **Done** (ADR-0035 §4b, v0.54.0). TEST-DASH-01.

**Follow-ups from v0.52.0** (ADR-0097; accepted 2026-12-24, PO; in this order):

- [x] **Filter by BSI's attributes on the catalog and profile read pages (S).** **Done** (ADR-0097 §10, v0.53.0): a catalog keeps it in its address. TEST-ATTR-03.
- [x] **Say when a selection lacks prerequisites (S–M).** **Done** (ADR-0097 §11, v0.53.0): named and added in one click, with chains. TEST-PREREQ-01/02.
- [x] **Draw only the visible rows of long control lists (M).** **Done** (ADR-0097 §12, v0.53.0): 0.21 → 0.16 s to open, 0.14 → 0.09 s after "Reset filters" (production build). TEST-LONGLIST-E2E-01.
- [x] **From a threat on the dashboard to its controls (S–M).** **Done** (ADR-0035 §4a, v0.53.0): table by threat. TEST-DASH-01/06.

**Follow-ups from v0.50.0** (accepted 2026-12-24, PO):

- [ ] **Texts TALOS writes into documents (S–M).** "Remediation: …", "Bootstrapped from …" and role titles are always English (`poamGeneration.ts`, the bootstrap generators,
  the `blank.ts` files). Write them in the language of the document (ADR-0045, ADR-0095 §5).
- [ ] **Half-filled rows as unsaved input (S).** A role, party or link that was typed but not yet added is lost without a question (ADR-0096 §1).

**Follow-ups from v0.49.0** (accepted 2026-12-24, PO):

- [x] **Remember the focus between pages (M).** **Done** (ADR-0096 §3, v0.50.0). TEST-FOCUS-01, TEST-LEAVE-E2E-01.
- [x] **Warn before input is lost (S–M).** **Done** (ADR-0096 §1, v0.50.0): assistants and editors. TEST-LEAVE-01/02, TEST-LEAVE-E2E-01.
- [x] **Guard test for unconnected hints (S).** **Done** (ADR-0082 §2, v0.50.0). TEST-FIELD-03, TEST-FIELD-E2E-01.

**Order and answers** (PO, 2026-12-23): v0.43.0 (done) BSI data model (without changing the TALOS namespace of ADR-0045: BSI will relax its rule), duplicate ids and
`oscal-version` (rest of "validator's rules"), capability editor, OSCAL alters · v0.44.0 (done) notifications (opt-in, POA&M deadlines, only while TALOS is open),
architecture view (relations of assets by import and small editor; older environment zips need not load) · v0.45.0 (done) AI and assessment tools: prototype and threat model
first, then a new approval (Claude Code and Codex through a local companion, Ollama directly; proposals only; one documented format).

### older, please check before implementing
- [x] **Cull ADR mentions from the frontend (S).** **Done** (ADR-0052, ADR-0083, v0.40.0): the texts explain, a guard keeps ids out. TEST-TERMS-01.
- [x] **Capability editor for component-definitions (S–M).** **Done** (ADR-0089, v0.43.0). TEST-CDEF-CAP-01.
- [x] **Cover the rest of OSCAL alters in the Modify editor (S).** **Done** (ADR-0089, v0.43.0). TEST-TAILOR-01/02.
- [x] **Owner action: protect `main`.** **Done** (seen on GitHub 2026-12-22): `main` requires Static, Unit, E2E and Build (ADR-0048 §4).
- [x] **Parameters (L).** **Done** (ADR-0051; PR A v0.4.0 rendering, PR B v0.5.0 SSP editing; PO answers 2026-12-13 Q1–Q7, full OSCAL support): full statements with items and markup; param precedence by-component → requirement → param values (catalog/profile) → choices (nested params) → label; constraints and guidelines; SSP by-components set open params (dropdown / checkboxes / text), profile values read-only; out-of-range values are a compliance warning; SSP read page shows each by-component's statement. TEST-PARAM-01/02, TEST-SSPPARAM-01/02, TEST-SSPPARAM-E2E-01.
- [x] **Reuse the validator's rules (M).** **Done** (ADR-0061 names and namespaces; ADR-0088, v0.43.0: ids that occur twice, released OSCAL versions). TEST-TALOSRULE-03, TEST-VER-01.
- [x] **BSI's data model.** **Done** (ADR-0088, v0.43.0): scope fields (also in profiles of a BSI-style bootstrap), structure, reference catalog; overlay on import since ADR-0061. TEST-SCOPE-01/02.

## Backlog / Tech Debt

### [x] #13 Tailoring by BSI attributes (M)
- **Done** (ADR-0097, v0.52.0): filter by security level, threats, modal verb, effort and protection goals; all shown controls are selected at once. TEST-ATTR-01/02, TEST-ATTR-E2E-01.

### [x] #14 Required remarks (S)
- **Done** (ADR-0081 entry step, ADR-0086 profile assistant, v0.49.0 component-definition assistant).

- [ ] Show what changed in a newer published version (M), from ADR-0046. **Mostly done with #10a (ADR-0055):** the version dialog previews the changes; open: a preview before choosing to load, and the old and new wording side by side. Before "Update from the library" (or adopting a newer version), show what differs between the workspace copy and the library version: controls added, removed or retitled, and changed parameters; for profiles, changed selections. Lets the user judge the update before the ADR-0043 dialog replaces the content. Needs the library document loaded (cached, ADR-0039); compare by control id/label (ADR-0016).
- [ ] Assessment layer from OSCAL assessment objectives and methods (M, with todo #11). OSCAL controls can carry assessment-objective and assessment-method parts. An assessment-plan generator can take its test steps from them instead of free text.

### Smaller items

- [x] **Gate tests G2c/G2d (S).** **Done** (ADR-0040 §6). TEST-SCHEMA-08.
- [ ] **Follow-ups from the example data (ADR-0063; accepted by the PO 2026-12-21):**
  - [x] **Bug: a chosen version does not stick (S).** **Done** with ADR-0064 §4. With two stored versions of one document, choosing one under "Resolve…" leaves the reference ambiguous: `bindReference` only adds document-ids, which both versions share. Confirmed for an SSP's `import-profile`; profile imports, component-definition imports and control sources bind the same way (check them). Component sources of SSPs already remember the choice (`bindComponentSource`, in the provenance). Contradicts ADR-0054 §3.
  - [x] **POA&M from results with several audits (S).** **Done** (ADR-0059 amendment, v0.23.0): the latest finding per control counts.
  - [ ] **Dashboard hint for a missing catalog (S).** Risk Coverage shows every threat as "unmapped" when the catalog the profiles use is not loaded. Say so there and offer the import (reuse `<MissingLibraryCatalogs>`).
  - [ ] **Remove unused component-definition resources (S).** Removing the last component taken from a component-definition leaves its back-matter resource in the SSP. Remove it when nothing else refers to it.
- [ ] **Follow-ups from references, library and expert option (ADR-0064–0066; accepted by the PO 2026-12-21):**
  - [x] **"Resolve…" in the assessment editors (S).** **Done** with ADR-0067.
  - [ ] **Remove the `unresolvedReferences` store (S).** The profile and component-definition editors write it, nothing reads it; open references are derived from the documents (ADR-0064 §2). Amends ADR-0014.
  - [x] **One German wording for the assessment layer (S).** **Done** (ADR-0083, v0.40.0): Prüfplan, Prüfergebnisse, Prüfung.
  - [ ] **Searchable keyword filter in the library (S).** Add a search field to its dropdown once BSI adds more keywords (11 today, 10 of them from one document).
  - [ ] **Owner action: report to BSI (S).** References in component-definitions that name no published file (`attachment:` links, old file names, internal URLs) and outdated property names (`Keywords`, `norm`, `product`). Mappings (added 2026-12-22): the source catalogs (ISO 27001 Annex A, IT-Grundschutz 2023) are not where the files point to; the ISO file has two provenance fields OSCAL does not know (`qa-reviewed`, `qa-note`); Kernel targets use old ids; `PERF.1.1.1`, `PERF.6.1.3`, `GC.10.1` (ISO 5.7, 5.37) and `VRB.1.2` name controls that no longer exist.
- [x] **Localization sweep (S–M).** **Done** (ADR-0095, v0.50.0), with a guard. TEST-MSG-01/02.
- [ ] **Keep SSP titles on a bootstrap re-run (S).** Accepted 2026-12-22 (PO). A re-run sets the title to the asset name (`applySspPlan`), also over a title the user chose; it should only fill an empty one.
- [x] **"App update available" (S)** (ADR-0004 amendment, v0.27.0): notice when another tab still runs an older release.
- [x] **App size: trim it and review the budget.** **Done** (ADR-0074, v0.30.0): shell 243 → 135 KB, landing image 7.0 MB → 344 KB, checked in CI.
- [ ] **Review the size budget and optimize existing content (S–M).** Accepted 2026-12-22 (PO), follow-up of ADR-0074.
  (1) Decide whether 250 KB and 400 KB per image still fit: v0.30.0 needs 135 KB. (2) Look for more to trim: the logo (135 KB PNG shown at 140 px),
  the bundled BSI library index and `fflate` in the shell, and the validators (11–29 KB each).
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
| 2026-11-16 | Assessment MVP | Generator + table editor | #11 |
| 2026-11-18 | BSI 1.1.x version warning | Show on every adopt, like uploads | (implemented in #2) |
