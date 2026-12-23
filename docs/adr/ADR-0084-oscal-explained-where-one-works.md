# ADR-0084: OSCAL Explained Where One Works

- **Status:** Approved
- **Date:** 2026-12-23
- **Deciders:** Product owner (follow-up of ADR-0082 "More OSCAL background"; depth and look, Q4 and Q5 approved 2026-12-23),
  engineering (marked)
- **Amends:** ADR-0066 (what the option shows), ADR-0081 §4 (not only on the homepage), ADR-0047 §1 (notes on pages and tabs)
- **Decision IDs:** ADR-0084 (references ADR-0052, ADR-0082, ADR-0083)

## Context

The option "I know OSCAL: show the background" explained OSCAL on the homepage only. Whoever learns OSCAL with TALOS needs it
where the work is done: in documents, editors and assistants.

## Decision

1. **Depth (PO).** One explanation for each type of document, each tab and each assistant. A single field has one only where OSCAL's
   term is not obvious from its label (nine today: language, keywords, address of a link, source, component and status of a
   by-component, authorization boundary, type of a system id, type of a task). Explaining every field would bury the forms.
2. **Look (PO).** A short, muted line that begins with "OSCAL:" and is always visible while the option is on. It stays off by default.
3. **OSCAL's own names** are written as code, e.g. `import-profile`: they are what one finds in the file. *(engineering)* A test
   compares each with the NIST schemas and fails on a name OSCAL does not have.
4. **One place** *(engineering)*. `src/shared/oscalNotes.ts` lists the notes, `<OscalNote>` shows one, and the texts are
   `oscal_note_<id>`. `<ArtifactTabs>` adds those of the document and its tabs, so read page and editor say the same.
   `<Field oscal>` adds one to a field and ties it to the control, so that a screen reader reads it after the hint. The text
   editor, the search, the suggestions and the version dropdown lost that description, hints included; they pass it on now.
5. **What is not OSCAL** says so: the coverage of a mapping is calculated by TALOS. The tab "BSI rules" explains itself.

## Consequences

**Positive:** the names of the file and the words of the app stand side by side. **Negative:** about 50 texts per language, loaded
with the language also when the option is off; they must follow a new OSCAL version (the test names the ones that no longer fit).

## Tests
TEST-EXPERT-03 (texts, names in the schemas, page, tab, field), TEST-EXPERT-02 (E2E: every tab of every type, every assistant, phone).
