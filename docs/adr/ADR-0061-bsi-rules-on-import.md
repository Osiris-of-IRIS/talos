# ADR-0061: BSI's Own Rules for OSCAL Files, Checked on Import

- **Status:** Approved
  — amended by ADR-0112 (not for other publishers)
- **Amended by ADR-0066:** the findings dialog and tab show only with the OSCAL expert option on.
- **Date:** 2026-12-21
- **Deciders:** Product owner (2026-12-18 and 2026-12-21, ticket #10b), engineering (mechanics, marked)
- **Decided by:** product owner (§1, §2, §4, §5), engineering (everything marked)
- **Amends:** ADR-0039 (one more live file, index field `schemas`), ADR-0047 (tab "BSI rules")
- **Decision IDs:** ADR-0061 (references ADR-0002, ADR-0005, ADR-0040, ADR-0043, ADR-0045)

## Context

BSI publishes rules for OSCAL files as a JSON schema that validates next to the NIST schema
(`documentation/schemas/bsi_oscal_overlay_schema.json`, version 1.5.0): namespaces and names of its
properties, where they may stand, timestamps, required content of component-definitions. BSI's own
library follows them only partly: 10 of its 24 files have findings (@ `6d4a2b8`).

## Decision

### 1. Findings only inform (PO)
They are shown and stored, and nothing else: no compliance issue (ADR-0040), no gate, no export
warning. A check that fails never affects the import.

### 2. Which files (PO)
Files from the BSI library, and any other file with at least one property in a BSI namespace, former
spellings included. A BSI-like name alone (`scope`, `method`) does not count. Models the schema has no
rules for (SSP, assessment layer) are not checked.

### 3. Live rules, bundled copy as fallback (PO); interpreted, not compiled (engineering)
The live file is loaded once per session, one attempt, 5 s. If it cannot be loaded or used (other
schema draft, broken reference), the bundled copy in `schemas/bsi/` is used and the reason logged; the
next import tries the live file again. The findings say which version was used.

The Content-Security-Policy allows loading the file but forbids `eval`, which Ajv needs to compile a
schema at runtime. `@cfworker/json-schema` (MIT, no dependencies) interprets it instead. It is slower
(Grundschutz++: 0.55 s, Ajv: 0.03 s), which is acceptable after an import. A contract test compares its
verdicts and places with Ajv's.

### 4. What is reported (PO)
Every finding, also for TALOS's own `language` and `keywords` namespace (ADR-0045): that namespace
stays, and BSI will relax its rule. Messages are BSI's text (`x-message`), untranslated.
*(engineering)* The innermost rule with a message gives the finding; one finding per field and message.

### 5. One findings list (PO)
A searchable, filterable list of coloured cards. It opens after an import with findings and is a tab
on the document's read page. *(engineering)* The colour follows the kind (missing content, namespace,
property, format), which each card also names. The dialog lives at the app root, because the check ends
after the import and the page may be gone.

### 6. As imported (engineering)
The file as received is checked, not what TALOS would export. The result is kept on the record
(`StoredArtifact.bsiCheck`; IndexedDB only, never exported, `updatedAt` unchanged). Edits in TALOS keep
it; a new version of the document replaces it.

## Consequences
**Positive:** BSI's current rules apply without a TALOS release; the findings are at hand later.
**Negative:** the largest catalogs block the page for about half a second after the import; one more
runtime dependency; documents imported earlier have no result until they are imported again.

## Observability
`BSI rules checked` (`model`, `findings`, `overlayVersion`, `overlaySource`, `durationMs`), a warning
when the bundled copy is used, an error when a check fails; `getBsiRulesStats()`.

## Tests
TEST-BSIRULES-01 (files, findings, Ajv contract), -02 (live/bundled, import), -03 (UI), -04 (E2E under
the real CSP); harness `schema-snapshot`.
