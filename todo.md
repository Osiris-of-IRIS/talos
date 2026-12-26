# TALOS backlog

Each ticket is implemented on its own branch with tests first (CodeCraft), reviewed by the lead and merged by the product owner.
Every product-owner decision becomes, or amends, an ADR in the ticket that implements it ("Decided by: product owner").

Status: `[ ]` open · `[~]` in progress · `[x]` done
Effort: S / M / L

---

## High Priority

### Feedback of users
Six items of 2026-12-25, plan approved the same day. **Built** (ADR-0106, ADR-0107, v0.62.0), in review by the PO: result of the bootstrap as a dialog, tabs and search for assets, actions at
the top right, tree of the SSP groups, "Connect" first, suggested roles. No suggestions for NIST (PO, 2026-12-26). Next (PO): v0.62.1 with the bugs below, v0.63.0 "Record why
a category does not apply", then I2.

**Bugs of earlier releases** (found by the code review of v0.62.0; accepted 2026-12-26, PO), for v0.62.1:

- [ ] **A new due date is ignored after the management sent a risk back (S).** `classify` in `riskApproval.ts` writes it only when the old one has passed (ADR-0103).
- [ ] **A withdrawn acceptance of a risk comes back when it is submitted again (S).** `setRiskStatus` in `poamState.ts` logs nothing when it leaves `deviation-requested` (ADR-0101, ADR-0103).
- [ ] **A corrected result keeps the observations that contradict it (S).** `withResultRow` replaces only those of the objectives it gets; keep what comes from elsewhere (ADR-0058 §2a).
- [ ] **"Accept all" names the first tool for the evidence of all (S).** `applyResults` in `accept.ts`; one assessment can span several calls (ADR-0104).
- [ ] **No warning in the audit dialog when the companion is outdated (S).** `AutomatedAudit.tsx` checks only the connection; compare the version as `Connect.tsx` does.

**Follow-up of v0.62.0** (accepted 2026-12-26, PO):

- [ ] **Edit who belongs to a group on the page of the SSP groups (S–M).** Today only in the editor of each SSP (ADR-0037 §3, ADR-0106 §5).

### New ideas
From the PO, 2026-12-25; order accepted the same day. Each needs a plan and the PO's approval before it starts.

**Order:** I3 step 1 (done, v0.59.0) → I4 (done, v0.60.0) → I6 (built, v0.61.0) → feedback of users (built, v0.62.0) → bugs (v0.62.1) → why a category does not apply (v0.63.0) → I2 → I3 step 2 with C2 → I1 → I5 (concept only). Then C3, C4, D1–D6; small follow-ups go along where they fit. The weekly drift check is worth doing early.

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
- [ ] **I2. Excel round trip for implementations (M–L).** The security officer saves a simple list (control, what is required, status, description, note) for an admin or a department and
  loads it back; changes become proposals. A second format of the exchange of ADR-0100, also for people who are not in the list. Locked columns, choice list for the status, hidden ids; refuse
  what does not fit, show what changed in TALOS meanwhile. Files are untrusted: limits on size and unpacking, formulas never run or written. Needs a library: check `write-excel-file` and
  `read-excel-file` (MIT, maintained, use `fflate` like TALOS) first; `xlsx` and `exceljs` on npm are not maintained.
- [~] **I3. Risk management by BSI 300-1 annex 3 (L).** The table of the 35 criteria is in ADR-0103. Contains the former C1.
  - [x] **Step 1 (M): unmet SOLLTE and the approval of the management.** **Done** (ADR-0103, v0.59.0). TEST-RISK-01–03, TEST-RISK-E2E-01.
  - [ ] **Step 2 (L, with C2): the register.** Risks of processes and assets: protection goals, priority, own scales, risk appetite and acceptance criteria (7, 8, 13–15, 21, 22), high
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

- [ ] **Record why a category does not apply (S–M).** The bootstrap names categories without an asset again on every run (ADR-0102 §3).
- [ ] **Show when a component-definition changed after it was taken over (M).** The SSP keeps the old text without a hint (ADR-0102 §1).
- [ ] **Merge duplicate actions from older POA&Ms (S).** Today they are only shown (ADR-0101 §1).
- [ ] **Notify before an accepted risk ends (S).** Today only after it has ended (ADR-0090, ADR-0101 §5).
- [ ] **Accepted risks on the dashboard (S).** They appear only in the POA&M views.

**C. Foundations:**
- [ ] **C2. Business processes and protection need (L).** Passed on to assets; FIPS 199 levels for NIST.
- [ ] **C3. Approval of documents and history (M).** `content-approver`; an entry per change. Approval of risks is in I3.
- [ ] **C4. Inherited controls (L).** `export`, `inherited`, `leveraged-authorizations`.

**D. Outputs and connections:**
- [ ] **D1.** Management report and Statement of Applicability to print (M). **D2.** ISO status proposed from Grundschutz++ (M). **D3.** Audit programme: what is due (M–L).
- [ ] **D4.** Read XCCDF and SARIF (L). **D5.** Small ones (S each): parameter values in assessment objectives, NIST's aggregated parameters, NIST baselines find their
  catalog by file name, scope and protection need on the page of the SSP, grades of findings. **D6.** Edit descriptions per statement (M).

**Follow-ups from v0.44.0** (ADR-0091; accepted 2026-12-23, PO):

- [ ] **Departments as staff groups in the example (S).** Today there is only "Mitarbeitende (alle Standorte)". BSI's description says who uses which application; the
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
- [ ] **Weekly drift check (S).** A scheduled GitHub Actions job runs `npm run check:library -- --json`. It only reports and never blocks a deploy. PO-approved, ADR-0039.
  Run `tools/gen-library-index.mjs` in its GitHub API mode once with a token as well; only `--clone` is verified.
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
