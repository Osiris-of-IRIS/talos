# TALOS backlog

Each ticket is implemented on its own branch with tests first (CodeCraft), reviewed by the lead and merged by the product owner.
Every product-owner decision becomes, or amends, an ADR in the ticket that implements it ("Decided by: product owner").

Status: `[ ]` open · `[~]` in progress · `[x]` done
Effort: S / M / L

---

## High Priority

### Feedback of users
Six items of 2026-12-25, plan approved the same day. **Done** (ADR-0106, ADR-0107, v0.62.0): result of the bootstrap as a dialog, tabs and search for assets, actions at
the top right, tree of the SSP groups, "Connect" first, suggested roles. No suggestions for NIST (PO, 2026-12-26). **Categories that do not
apply, and information as a target object: done** (ADR-0108, v0.63.0).

**Bugs of earlier releases** (found by the code review of v0.62.0; accepted 2026-12-26, PO): all five fixed in v0.62.1 (ADR-0058 §2a, ADR-0103, ADR-0104).

**Follow-up of v0.62.0** (accepted 2026-12-26, PO):

- [ ] **Edit who belongs to a group on the page of the SSP groups (S–M).** Today only in the editor of each SSP (ADR-0037 §3, ADR-0106 §5).

### Feedback of users, second round
Seven items of 2026-12-26 (PO), next after v0.65.0 and before the risk register. Each needs a plan and the PO's approval before it starts. "Today" was looked up in the code on the same day.

- [ ] **F1. "Im SdT-Viewer ansehen" opens the document (S, bug).** Today the viewer opens without it, although it supports deep links. Looked up 2026-12-26: the viewer reads
  `?url=` (full address, may repeat) and `kind=` (`catalog`, `component-definition`, `mapping-collection`; optional); `viewerHref` (`src/config.ts`) uses the right parameter but gets the wrong value. In SSPs, component-definitions and their assistant it is the path within
  BSI's repository instead of the full address. The page of a catalog looks for that path where the record does not keep it (`CatalogDetailPage.tsx`; it is in `identity.libraryPath`), so nothing is passed. Amends ADR-0008.
- [ ] **F2. Order of step 2 in the navigation (S).** Assets first, then SSPs and their groups, then component-definitions, then the assistants (`src/app/navigation.ts`, ADR-0081; homepage and sidebar follow).
  To decide: where "Geschäftsprozesse" (v0.65.0) goes; today it stands before the assets, as BSI starts there.
- [ ] **F3. Use the room on the right of large screens (M–L).** A second view, for example a chat when a language model is connected (with I1), quick links, or the list of all assistants, which would
  make the navigation on the left shorter. Needs a design first: what it shows on which page, and what happens on small screens.
- [ ] **F4. Back-matter leads to what TALOS has (M).** Entries often name a document or an asset of the workspace, such as the domain controller, but are plain text (`BackMatterView.tsx`). Find it by uuid or
  document-id with `resolveReference` (ADR-0067) and make it a link. To decide: only shown, or written into the document as a relative link too (matters for exports, ADR-0054).
- [ ] **F5. The library shows mappings by default (S); other OSCAL libraries (M–L, optional).** They are left out by the type filter that is set at the start (`DEFAULT_LIBRARY_CATEGORIES`, ADR-0065). Then, if it is not much trouble, other well-known OSCAL libraries; many are less
  curated than BSI's. Needs a choice of sources first, with license, quality and address (CSP; amends ADR-0005, ADR-0039).
- [ ] **F6. Short titles of the audits in the example (S).** "Internes Audit Community Institute Auckland" is in the title of plans and results, and again their tag; the tag is enough.
  `tools/community-institute-example/build.ts`, then generate the example again (ADR-0063).
- [ ] **F7. The bootstrap assistant in two steps (M).** Today everything is on one page that grows once style and source are chosen. First style and source with a button to confirm, then a second page for
  information types and responsibilities. `BootstrapAssistantPage.tsx` (ADR-0026, ADR-0099, ADR-0106); going back must keep what was typed (ADR-0096).

### New ideas
From the PO, 2026-12-25; order accepted the same day. Each needs a plan and the PO's approval before it starts.

**Order:** I3 step 1 (done, v0.59.0) → I4 (done, v0.60.0) → I6 (built, v0.61.0) → feedback of users (done, v0.62.0) → bugs (built, v0.62.1) → why a category does not apply (done, v0.63.0) → I2 (built, v0.64.0) → C2 (built, v0.65.0) → feedback of users, second round (F1–F7) → I3 step 2 → I1 → I5 (concept only). Then C3, C4, D1–D6; small follow-ups go along where they fit.

**Decided** (PO, 2026-12-25): TALOS may hold API keys, only in memory and with a warning that shared documents go to the provider (I1; amends ADR-0092). The management is the role
`authorizing-official`, shown as "Institutionsleitung" (I3). Each organization runs its own database; TALOS without a server stays as it is (I5).

- [ ] **I1. AI chat in TALOS (L).** Chat beside the documents, with the sharing, operations and proposals of ADR-0092. Starts from the Ollama chat in the settings (`localModels.ts`):
  one conversation, one adapter per provider. What works where (checked 2026-12-25):

  | The user has | Way | State |
  | --- | --- | --- |
  | Ollama, LM Studio, llama.cpp, vLLM | Page → server on this computer | Works today, in the settings only (I6) |
  | Key of Anthropic | Page → API; it answers browsers (CORS preflight seen) | Allowed by the PO, in memory only; one more address in the CSP |
  | Key of OpenRouter | The same; sign-in by OAuth PKCE instead of pasting a key | The same; CORS not checked |
  | Claude subscription | Chat in Claude Code, proposals in TALOS (companion) | Works today. Anthropic forbids other apps to offer its login or to use a plan for their users; whether the companion may start Claude Code for a chat has to be asked |
  | ChatGPT subscription | Chat in Codex (companion) | Codex not tried yet. "Sign in with ChatGPT" is said to be open to local and open-source apps, hosted ones have to apply: check at OpenAI |

  Only a program on the computer (companion with Claude Code or Codex) can check how a system is really set up; a chat in the page knows only the documents, and should say so.
- [~] **I2. Excel round trip for implementations (M–L).** **Built** (ADR-0109, v0.64.0). TEST-XLSX-01, TEST-EXCEL-01/02, TEST-EXCEL-E2E-01. In review by the PO.
  - [ ] **Try it in Excel (S).** Checked with LibreOffice only; no Excel was available here.
  - [ ] **Proposals outside the settings (S–M).** They are under "Automatisierung", which is hard to find for changes that come from people (ADR-0092 §13, ADR-0100, ADR-0109; accepted 2026-12-26, PO).
  - [ ] **Excel for people in the list (S).** Save only what one person is responsible for, as the file of ADR-0100 does (accepted 2026-12-26, PO).
- [~] **I3. Risk management by BSI 300-1 annex 3 (L).** The table of the 35 criteria is in ADR-0103. Contains the former C1.
  - [x] **Step 1 (M): unmet SOLLTE and the approval of the management.** **Done** (ADR-0103, v0.59.0). TEST-RISK-01–03, TEST-RISK-E2E-01.
  - [~] **Step 2 (L): the register. After the feedback of users; plan approved 2026-12-26 (PO).** Method, register, drafts and decisions as one ADR (0111). Four grades stay, names, criteria and matrix can change; the method is in the SSP
    of the ISMS, new risks in its POA&M. The management also approves protection need and order of the processes (2.10). Closes two gaps of v0.59.0: a reason for the impact (19), and the risk after treatment (30). Risks of processes and assets: protection goals, priority, own scales, risk appetite and acceptance criteria (7, 8, 13–15, 21, 22), high
    protection need and assets not covered (32, 33), the management authorizes method and criteria (9), risk owners authorize the plan (31), yearly review (35). TALOS drafts the risks.
- [x] **I4. Automated audit from an assessment plan (M).** **Done** (ADR-0104, v0.60.0, companion 1.2.0). TEST-AUDIT-01–03, TEST-AUDIT-E2E-01. In review by the PO; not tried with a real Claude Code or Codex.
- [~] **I6. Local language models, as easy as possible (M).** **Built** (ADR-0105, v0.61.0): four local servers with one button, the audit with a local model. In review by the PO. TEST-LOCAL-01/02.
  No audit control by control (PO, 2026-12-25): users would copy hundreds of commands.
  - [ ] **Try it (S).** One audit with a cloud model and one with a local one; the guide then names models that are good enough. Needs the PO: no real model was available here.
- [ ] **I5. Optional shared database with roles and sign-in (XL).** Design first: a concept, a threat model and an ADR, no code. Changes ADR-0002, ADR-0004 and the non-goals of `security.md`; TALOS without a
  server has to stay. A browser cannot speak LDAP: sign-in by OpenID Connect, LDAP behind an identity provider or the server. Open: roles, two people in one document, history, moving a workspace.
  With accounts, approvals (I3) prove who gave them.

### Framework review: BSI-Standard 300-1, NIST SP 800-53, ISO/IEC 27001
Done 2026-12-24 by three experts who built and audited an ISMS in the app; list and answers accepted the same day (PO). A, R and B are done (v0.55.0 to v0.58.0, ADR-0098 to ADR-0102).
Focus: automate the management process; one solution for all three frameworks.

**Follow-ups from v0.56.0** (ADR-0099, ADR-0100; accepted 2026-12-25, PO):

- [ ] **NIST's other parameters that name people (M).** Such as AC-2; the bootstrap asks only for the policy controls `XX-1` (ADR-0099 §3).
- [ ] **Edit or remove a role on a component's implementation of a requirement (S).** Today it is only shown (`by-component` in `responsiblePlaces.ts`).
- [ ] **Merge people who are in the list twice (S).** Happens after loading another environment, where the same person has another uuid (ADR-0100 §1).

**Follow-ups from v0.57.0 and v0.58.0** (ADR-0101, ADR-0102; accepted 2026-12-25, PO):

- [ ] **Show when a component-definition changed after it was taken over (M).** The SSP keeps the old text without a hint (ADR-0102 §1).
- [ ] **Merge duplicate actions from older POA&Ms (S).** Today they are only shown (ADR-0101 §1).
- [ ] **Notify before an accepted risk ends (S).** Today only after it has ended (ADR-0090, ADR-0101 §5).
- [ ] **Accepted risks on the dashboard (S).** They appear only in the POA&M views.

**Follow-up from v0.63.0** (ADR-0108; accepted 2026-12-26, PO):

- [ ] **Say on the page of the ISMS SSP that a reason is outdated (S).** When the category has an asset by now; today only the next run says so.

**C. Foundations:**
- [~] **C2. Business processes and protection need (L).** **Built** (ADR-0110, v0.65.0). TEST-NEED-01 to 04, TEST-NEED-E2E-01. In review by the PO.
- [ ] **C3. Approval of documents and history (M).** `content-approver`; an entry per change. Approval of risks is in I3.
- [ ] **C4. Inherited controls (L).** `export`, `inherited`, `leveraged-authorizations`.

**D. Outputs and connections:**
- [ ] **D1.** Management report and Statement of Applicability to print (M). **D2.** ISO status proposed from Grundschutz++ (M). **D3.** Audit programme: what is due (M–L).
- [ ] **D4.** Read XCCDF and SARIF (L). **D5.** Small ones (S each): parameter values in assessment objectives, NIST's aggregated parameters, NIST baselines find their
  catalog by file name, scope and protection need on the page of the SSP, grades of findings. **D6.** Edit descriptions per statement (M).

**Follow-ups from v0.44.0** (ADR-0091; accepted 2026-12-23, PO):

- [ ] **Departments and roles as staff groups in the example (S).** Also administrators, managers and the "Institutionsleitung": a run lists their categories as without an asset (ADR-0108; accepted 2026-12-26, PO). Today there is only "Mitarbeitende (alle Standorte)". BSI's description says who uses which application; the
  number of assets (97) is written in texts and tests.
- [ ] **The architecture view as PNG (S–M).** Like ring and starchart; it is made of page elements, so it needs a drawing of its own.

**Follow-ups from v0.50.0** (accepted 2026-12-24, PO):

- [ ] **Texts TALOS writes into documents (S–M).** "Remediation: …", "Bootstrapped from …" and role titles are always English (`poamGeneration.ts`, the bootstrap generators,
  the `blank.ts` files). Write them in the language of the document (ADR-0045, ADR-0095 §5).
- [ ] **Half-filled rows as unsaved input (S).** A role, party or link that was typed but not yet added is lost without a question (ADR-0096 §1).

**Order and answers** (PO, 2026-12-23): v0.43.0 (done) BSI data model (without changing the TALOS namespace of ADR-0045: BSI will relax its rule), duplicate ids and
`oscal-version` (rest of "validator's rules"), capability editor, OSCAL alters · v0.44.0 (done) notifications (opt-in, POA&M deadlines, only while TALOS is open),
architecture view (relations of assets by import and small editor; older environment zips need not load) · v0.45.0 (done) AI and assessment tools: prototype and threat model
first, then a new approval (Claude Code and Codex through a local companion, Ollama directly; proposals only; one documented format).

## Backlog / Tech Debt

- [ ] **Show what changed in a newer published version (M).** The version dialog previews the changes (ADR-0055). Open: a preview before choosing to load, and the old and new wording side by side.

### Smaller items

- [ ] **Follow-ups from the example data (ADR-0063; accepted by the PO 2026-12-21):**
  - [ ] **Dashboard hint for a missing catalog (S).** Risk Coverage shows every threat as "unmapped" when the catalog the profiles use is not loaded. Say so there and offer the import (reuse `<MissingLibraryCatalogs>`).
  - [ ] **Remove unused component-definition resources (S).** Removing the last component taken from a component-definition leaves its back-matter resource in the SSP. Remove it when nothing else refers to it.
- [ ] **Follow-ups from references, library and expert option (ADR-0064–0066; accepted by the PO 2026-12-21):**
  - [ ] **Remove the `unresolvedReferences` store (S).** The profile and component-definition editors write it, nothing reads it; open references are derived from the documents (ADR-0064 §2). Amends ADR-0014.
  - [ ] **Owner action: report to BSI (S).** References in component-definitions that name no published file (`attachment:` links, old file names, internal URLs) and outdated property names (`Keywords`, `norm`, `product`). Mappings (added 2026-12-22): the source catalogs (ISO 27001 Annex A, IT-Grundschutz 2023) are not where the files point to; the ISO file has two provenance fields OSCAL does not know (`qa-reviewed`, `qa-note`); Kernel targets use old ids; `PERF.1.1.1`, `PERF.6.1.3`, `GC.10.1` (ISO 5.7, 5.37) and `VRB.1.2` name controls that no longer exist. Added 2026-12-24: BES.1.4, DET.4.13.1 and REA.2.5 are "erhöht" with SOLLTE, all others KANN. Added 2026-12-25: RISK.1.10 refers to RBT.8.1, and the catalog has no practice RBT.
- [ ] **Review the size budget and optimize existing content (S–M).** Accepted 2026-12-22 (PO), follow-up of ADR-0074.
  (1) Decide whether 250 KB and 400 KB per image still fit: v0.30.0 needs 135 KB. (2) Look for more to trim: the logo (135 KB PNG shown at 140 px),
  the bundled BSI library index and `fflate` in the shell, and the validators (11–29 KB each).
- [ ] **Library cache freshness (S).** Re-check cached library files against BSI on adopt with a conditional GET (ETag). PO-approved, ADR-0039.
- [ ] **Try `tools/gen-library-index.mjs` in its GitHub API mode (S).** Once, with a token; only `--clone` is verified. The weekly drift check is done (v0.63.0, `library-drift.yml`).
- [ ] **Unknown-category warning in the Profile Assistant picker (S).** Today only the bootstrap warns.
- [ ] **Low priority (S).** Detail pages show "exports as 1.2.3" next to an older stored `oscal-version`.
- [ ] **Follow-ups from #5 (ADR-0043):**
  - [ ] **Conflict: choose the record to update (S).** Today a conflict (several stored entries match, none the same version) only offers "add as a separate entry" or cancel; the user deletes extras and reloads. A radio list "update this one" would save a step.
  - [ ] **Warn before overwriting TALOS edits (S).** Update in place replaces the whole content; for editable types (profiles, component-definitions, SSPs) the dialog could say "edited in TALOS since it was loaded" (e.g. `updatedAt` after the last import) and recommend "keep both" then.
- [ ] **Asset editing (S–M).** Only relations can be edited (ADR-0091); name, type, responsible and the other fields need a JSON/CSV round trip. The merge rule of ADR-0042 (keep the user's entry) applies.
- [ ] **Follow-ups from #3 (ADR-0040):**
  - [ ] **OSCAL metaschema constraints (M–L).** The compliance check is JSON-schema only. Allowed values with `allow-other="no"` (TALOS props now carry `ns` since #6 / ADR-0044, so they are out of scope here), cardinality rules (`by-component` for a `this-system` component) and cross-reference checks are not validated.
  - [ ] **Transitive compliance gate (S).** A compliant profile is accepted as an SSP baseline even when a catalog it resolves through is not compliant; gate the resolved chain, not only the picked artifact.
  - [ ] **Entity-search re-open (S).** After picking a result, typing into the still-focused `<EntitySearchField>` does not reopen the result list until it is blurred and focused again (found while testing the gate).
  - [ ] **Catalog fix path (S).** Non-compliant catalogs cannot be edited in TALOS; consider a minimal metadata editor (e.g. `last-modified`, `version`) so imported catalogs can be made compliant without leaving TALOS.
- [ ] **Follow-ups from #3b (ADR-0041, ADR-0040 §1a):**
  - [ ] **Wording "OSCAL-compliant" (S).** Since the creator became a warning, only an SSP whose sole problem is its import-profile is labelled "not OSCAL-compliant" while being schema-valid; consider "not compliant" / "not TALOS-compliant" in the badge, gate marker and upload toast.
