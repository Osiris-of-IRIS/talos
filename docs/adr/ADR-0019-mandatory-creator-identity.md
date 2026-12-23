# ADR-0019: Mandatory Creator Identity (name + email)

- **Status:** Approved — amended by ADR-0040 (2026-11-19) and by the product owner on 2026-12-05
  (a missing creator no longer blocks a download) and 2026-12-06 (it is a warning only)
  — amended by ADR-0086 (required in the profile assistant)
- **Date:** 2026-07-03
- **Deciders:** Human supervisor, engineering
- **Decision IDs:** ADR-0019
- **Relates to:** ADR-0003 (data model), ADR-0004 (persistence/file I/O), ADR-0007 (version/export), ADR-0017 (authoring scope)

## Context

Compliance artifacts are only useful downstream if their provenance is known: who authored
this document, and how are they reached. OSCAL expresses authorship through `metadata`
identity: a `role`, a `party`, and a `responsible-party` binding a party to a role. The
reserved role id `creator` denotes the primary author.

Until now TALOS captured roles/parties/responsible-parties (ADR-0017, T-141) but required none
of them, so an artifact could be exported with no identifiable author or contact. The
supervisor requires that **every OSCAL artifact declare a creator with at least a name and an
email**, while keeping optional richer party detail (address, organization membership).

This must respect the draft-friendly principle (PLAT-003, ADR-0004): editing is never blocked
by validation; validity is surfaced non-blocking and **enforced at export**.

## Decision

1. **Mandatory creator.** Every artifact must have a `responsible-party` with role-id
   **`creator`** whose referenced party (defined in `metadata/parties`) has a **name** and at
   least one non-empty **email address**. `creator` is the reserved OSCAL role id.

2. **Single source of truth.** `src/models/creator.ts` owns the rule: `CREATOR_ROLE_ID`,
   `getCreatorParties`, `validateCreator(metadata) → string[]` (empty ⇒ valid), `hasValidCreator`.

3. **Enforcement points**
   - **Editor (non-blocking):** the shared `MetadataEditor` shows a live creator status
     (warning listing what is missing, or "✓ Creator set"). Editing is never blocked.
   - **Export (blocking):** `validateForExport` gates `downloadArtifact`, which throws when the
     creator rule (or any future export rule) is unmet; the detail page surfaces the message.
     The gate lives in the DOM/download path, **not** in the pure `serializeArtifact`, so OSCAL
     round-trip/codec tests are unaffected. This is the first concrete rule of the export
     validity gate (T-151).
   - **Authoring seed:** new artifacts (`blank.ts`) start with a `creator` role so the author is
     guided to add a party (name + email) and assign it.

4. **Optional party detail.** Parties may additionally carry an **address** and
   **member-of-organizations** links (to organization parties defined in the same document);
   both are optional and edited per-party in the metadata editor.

5. **Referential integrity** (from ADR-0017) still holds: the creator can only reference a role
   and parties defined in the document, and deleting them cascades.

### Amendment 2026-11-19 (ADR-0040, backlog #3)
The creator rule remains the **only hard export blocker**, now reported as structured, localized
problems (`creatorProblems`, `src/shared/complianceMessages.ts`). The T-151 title/version checks
that `validateForExport` also enforced are required OSCAL fields and are now reported by the schema
compliance check, so an artifact missing them downloads as a draft after a warning naming them
(PO Q4) instead of being blocked. The creator rule is not part of OSCAL compliance and does not
affect the compliance gate for workflow inputs (BSI catalogs carry no creator).

### Amendment 2026-12-05 (backlog #3b) — Decided by: product owner
**Draft download is no longer blocked by a missing creator.** The creator rule (§1, unchanged:
`creator` responsible-party, party with name + at least one email) is enforced as a **TALOS-rule
compliance issue** (ADR-0040 §1a), which supersedes §3 "Export (blocking)" and the 2026-11-19
amendment's "only hard export blocker":
- A missing or incomplete creator makes the artifact **non-compliant**: it is **shown in the issue
  list** (badge, detail page, editor, blocked-input notice) and in the **draft warning** like any
  other non-compliance, and it **blocks the artifact as a workflow input** (compliance gate,
  ADR-0040 §6) — this now also applies to catalogs and third-party content without a creator.
- It **does not block a draft download**: the user is warned in the draft dialog and can download
  the file (named `…-draft.json`, content unchanged).
- **Superseded in part on 2026-12-06 (Decided by: product owner):** a missing creator is a
  **warning only**. It is shown in the issue list and in the download warning (draft dialog, or a
  warning toast for an otherwise compliant artifact, which downloads normally without `-draft`),
  but it is **not a compliance failure** and **never blocks an artifact as a workflow input** — of
  any type, including catalogs and BSI component-definitions (ADR-0040 amendment 2026-12-06).
  The two bullets above ("non-compliant", "blocks it as a workflow input") no longer apply.
- The editor's live creator status (§3) and the authoring seed / default creator (ADR-0033,
  ADR-0041) are unchanged. `validateForExport` is removed; `creatorProblems` stays the single
  source of the rule (`src/models/creator.ts`), consumed by `src/data/talosRules.ts`.

## Alternatives considered

- **Block editing/saving without a creator:** violates the draft-friendly principle; rejected in
  favour of non-blocking editor + export gate.
- **Accept any responsible-party as "author":** too loose; `creator` is the precise OSCAL role.
- **Require email only, not name:** a contactless or nameless author defeats the provenance goal.

## Consequences

**Positive:** every exported artifact has an identifiable, reachable author; the rule is testable
and centralized; extends cleanly to the general export-validity gate (T-151) and future NIST
schema validation (T-030).
**Negative:** users must supply creator identity before export; imported third-party files
lacking a creator cannot be re-exported until one is added (surfaced clearly, not silently).
**Neutral:** the creator is stored like any other responsible-party; no schema extension.

## References
- OSCAL metadata: role / party / responsible-party; reserved role id `creator`.
- `src/models/creator.ts`, `src/data/talosRules.ts` (since 2026-12-05; `validateForExport` removed), `MetadataEditor`.
- Tests: TEST-CREATOR-01, TEST-META-01, TEST-FILE-01, TEST-CDEF-01, TEST-TALOSRULE-01/02, TEST-SCHEMA-07/08.
