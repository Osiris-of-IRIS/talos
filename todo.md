# TALOS backlog

Each ticket is implemented on its own branch with tests first (CodeCraft), reviewed by the lead and merged by the product owner.
Every product-owner decision becomes, or amends, an ADR in the ticket that implements it ("Decided by: product owner").

Status: `[ ]` open · `[~]` in progress · `[x]` done
Effort: S / M / L

---

## High Priority

### New ideas
From the PO, 2026-12-25. Not planned yet: each needs answers of the PO before it starts; the order is open.

- [ ] **I1. AI chat in TALOS (L).** Chat beside the documents, with the sharing, operations and proposals of ADR-0092. Starts from the Ollama chat in the settings (`ollama.ts`):
  one conversation, one adapter per provider. What works where (checked 2026-12-25):

  | The user has | Way | State |
  | --- | --- | --- |
  | Ollama | Page → Ollama | Works today, in the settings only |
  | Key of Anthropic | Page → API; it answers browsers (CORS preflight seen) | Needs a new decision: ADR-0092 excludes keys in the browser; one more address in the CSP |
  | Key of OpenRouter | The same; sign-in by OAuth PKCE instead of pasting a key | The same decision; CORS not checked |
  | Claude subscription | Chat in Claude Code, proposals in TALOS (companion) | Works today. Anthropic forbids other apps to offer its login or to use a plan for their users; whether the companion may start Claude Code for a chat has to be asked |
  | ChatGPT subscription | Chat in Codex (companion) | Codex not tried yet. "Sign in with ChatGPT" is said to be open to local and open-source apps, hosted ones have to apply: check at OpenAI |

  Only a program on the computer (companion with Claude Code or Codex) can check how a system is really set up; a chat in the page knows only the documents, and should say so.
- [ ] **I2. Excel round trip for implementations (M–L).** The security officer saves a simple list (control, what is required, status, description, note) for an admin or a department and
  loads it back; changes become proposals. A second format of the exchange of ADR-0100, also for people who are not in the list. Locked columns, choice list for the status, hidden ids; refuse
  what does not fit, show what changed in TALOS meanwhile. Files are untrusted: limits on size and unpacking, formulas never run or written. Needs a library: check `write-excel-file` and
  `read-excel-file` (MIT, maintained, use `fflate` like TALOS) first; `xlsx` and `exceljs` on npm are not maintained.
- [ ] **I3. Risk management by BSI 300-1 annex 3 (L).** Review against its 35 minimum criteria (v1.0, 2026-10-20), result as a table in an ADR. Overlaps with C1 to C3. First comparison:
  - **There:** an accepted risk has a person, reason and end (28, 29); never for a MUSS (4.1.2); threats per control (basis for 17).
  - **Partly:** owner (16), treatment and measures (23–25): only for actions of the POA&M, not for risks.
  - **Missing, approval:** the management authorizes residual risks (30), risks above the acceptance criteria (27), and method, roles, criteria and risk appetite (9). Today any person can accept.
    Risk owners authorize the plan of measures (31).
  - **Missing, SOLLTE:** tell "not yet met" (reason needed; the management approves the remaining risk, 2.11) from "will not be met" (risk analysis with the threats of the control, 17, 34).
  - **Missing, register:** id, object, protection goals, likelihood, impact, level, priority (11, 14, 15, 18–22), yearly review (35), analysis for high protection need and assets not covered (32, 33).
- [ ] **I4. Automated audit from an assessment plan (M).** An AI client or tool works through a plan: reads what to check, checks it, proposes results. Today it can propose a plan and results, but not read
  a plan: an operation for objectives, methods, subjects and what is still open is missing. Also: evidence per objective, "could not be checked" with a reason instead of a guess,
  INTERVIEW left to people, a prompt that starts the audit, read-only commands advised. Related: D3, D4.
- [ ] **I5. Optional shared database with roles and sign-in (XL).** Design first: a concept, a threat model and an ADR, no code. Changes ADR-0002, ADR-0004 and the non-goals of `security.md`; TALOS without a
  server has to stay. A browser cannot speak LDAP: sign-in by OpenID Connect, LDAP behind an identity provider or the server. Open: who runs it, roles, two people in one document, history, moving a workspace.
  With accounts, approvals (I3) prove who gave them.

### Framework review: BSI-Standard 300-1, NIST SP 800-53, ISO/IEC 27001
Done 2026-12-24 by three experts who built and audited an ISMS in the app; list and answers accepted the same day (PO). Order: A → R → B → C → D.
Focus: automate the management process; one solution for all three frameworks.

- [x] **A. Figures one can rely on, nothing lost (M–L).** **Done** (ADR-0098, ADR-0026 §2a, ADR-0037 §5a, ADR-0053 §3a, ADR-0060 §3, v0.55.0). TEST-SSPREQ-01, TEST-HONEST-E2E-01.

- [x] **R. Responsibilities (L).** **Done** (R1–R6: ADR-0099, ADR-0100, v0.56.0): one field, assigned by practice or family in the bootstrap (all 42 parameters of BSI that name
  people), per asset, overview with gaps, people and their answers, example. TEST-RESP-01–06, TEST-PEOPLE-01/02, TEST-RESP-E2E-01.

**Follow-ups from v0.56.0** (ADR-0099, ADR-0100; accepted 2026-12-25, PO):

- [ ] **NIST's other parameters that name people (M).** Such as AC-2; the bootstrap asks only for the policy controls `XX-1` (ADR-0099 §3).
- [ ] **Edit or remove a role on a component's implementation of a requirement (S).** Today it is only shown (`by-component` in `responsiblePlaces.ts`).
- [ ] **Merge people who are in the list twice (S).** Happens after loading another environment, where the same person has another uuid (ADR-0100 §1).

**B. Automation:**
- [x] **B1. Close the loop on actions (M).** **Done** (ADR-0101, v0.57.0): one POA&M per system; TALOS proposes to close, open again and add. TEST-ACT-02/03.
- [x] **B2. Accept risks (S–M).** **Done** (ADR-0101 §5, v0.57.0). TEST-ACT-01, TEST-ACT-03.
- [x] **B3. Evidence (S–M).** **Done** (ADR-0058 §2a/§2b, v0.58.0): method used, tool as origin, hint on own work; editing a row loses nothing any more. TEST-EVID-01.
- [x] **B4. Answer once (M).** **Done** (ADR-0102 §1/§2, v0.58.0). TEST-FILL-01/02.
- [x] **B5. Check after the bootstrap (S–M).** **Done** (ADR-0102 §3, v0.58.0): 15 categories, 146 controls in the example. TEST-FILL-02.

**Follow-ups from v0.57.0 and v0.58.0** (ADR-0101, ADR-0102; accepted 2026-12-25, PO):

- [ ] **Record why a category does not apply (S–M).** The bootstrap names categories without an asset again on every run (ADR-0102 §3).
- [ ] **Show when a component-definition changed after it was taken over (M).** The SSP keeps the old text without a hint (ADR-0102 §1).
- [ ] **Merge duplicate actions from older POA&Ms (S).** Today they are only shown (ADR-0101 §1).
- [ ] **Notify before an accepted risk ends (S).** Today only after it has ended (ADR-0090, ADR-0101 §5).
- [ ] **Accepted risks on the dashboard (S).** They appear only in the POA&M views.

**C. Foundations:**
- [ ] **C1. Risk register (L).** Owner, likelihood, impact, treatment; scales in the settings; TALOS drafts risks (high need, SOLLTE never met, not covered assets). 300-1 annex 3.
- [ ] **C2. Business processes and protection need (L).** Passed on to assets; FIPS 199 levels for NIST.
- [ ] **C3. Approval and history (M).** `content-approver`, authorizing official; an entry per change.
- [ ] **C4. Inherited controls (L).** `export`, `inherited`, `leveraged-authorizations`.

**D. Outputs and connections:**
- [ ] **D1.** Management report and Statement of Applicability to print (M). **D2.** ISO status proposed from Grundschutz++ (M). **D3.** Audit programme: what is due (M–L).
- [ ] **D4.** Read XCCDF and SARIF (L). **D5.** Small ones (S each): parameter values in assessment objectives, NIST's aggregated parameters, NIST baselines find their
  catalog by file name, scope and protection need on the page of the SSP, grades of findings. **D6.** Edit descriptions per statement (M).

**Follow-ups from v0.44.0** (ADR-0091; accepted 2026-12-23, PO):

- [ ] **Departments as staff groups in the example (S).** Today there is only "Mitarbeitende (alle Standorte)". BSI's description says who uses which application; the
  number of assets (97) is written in texts and tests.
- [ ] **The architecture view as PNG (S–M).** Like ring and starchart; it is made of page elements, so it needs a drawing of its own.

**Follow-ups from v0.53.0** (ADR-0097, ADR-0035; accepted 2026-12-24, PO):

- [x] **The dashboard on phones (S).** **Done** (ADR-0079 §5, v0.54.0): all five tables. TEST-DASH-06, TEST-MAPUSE-05.
- [x] **Filter the controls of an SSP by threat (S–M).** **Done** (ADR-0097 §10a, ADR-0035 §4b, v0.54.0): by all attributes, linked from Risk Coverage. TEST-ATTR-04.
- [x] **Build the tooltip of a control only when it is shown (S–M).** **Done** (ADR-0016 §4, v0.54.0): long lists open in half the time. TEST-CTRL-02.
- [x] **Prerequisites and exclude lists (S).** **Done** (ADR-0097 §13, v0.54.0). TEST-PREREQ-01/02.
- [x] **Bug: Risk Coverage missed controls named by alt-identifier (S).** **Done** (ADR-0035 §4b, v0.54.0). TEST-DASH-01.

**Follow-ups from v0.50.0** (accepted 2026-12-24, PO):

- [ ] **Texts TALOS writes into documents (S–M).** "Remediation: …", "Bootstrapped from …" and role titles are always English (`poamGeneration.ts`, the bootstrap generators,
  the `blank.ts` files). Write them in the language of the document (ADR-0045, ADR-0095 §5).
- [ ] **Half-filled rows as unsaved input (S).** A role, party or link that was typed but not yet added is lost without a question (ADR-0096 §1).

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
  - [ ] **Owner action: report to BSI (S).** References in component-definitions that name no published file (`attachment:` links, old file names, internal URLs) and outdated property names (`Keywords`, `norm`, `product`). Mappings (added 2026-12-22): the source catalogs (ISO 27001 Annex A, IT-Grundschutz 2023) are not where the files point to; the ISO file has two provenance fields OSCAL does not know (`qa-reviewed`, `qa-note`); Kernel targets use old ids; `PERF.1.1.1`, `PERF.6.1.3`, `GC.10.1` (ISO 5.7, 5.37) and `VRB.1.2` name controls that no longer exist. Added 2026-12-24: BES.1.4, DET.4.13.1 and REA.2.5 are "erhöht" with SOLLTE, all others KANN. Added 2026-12-25: RISK.1.10 refers to RBT.8.1, and the catalog has no practice RBT.
- [x] **Localization sweep (S–M).** **Done** (ADR-0095, v0.50.0), with a guard. TEST-MSG-01/02.
- [x] **Keep SSP titles on a bootstrap re-run (S).** **Done** (ADR-0053 §3a, v0.55.0).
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
