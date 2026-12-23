# ADR-0083: One Word for One Thing — Terms Written Once

- **Status:** Approved
  — amended by ADR-0085 (how a sentence is built)
- **Date:** 2026-12-23
- **Deciders:** Product owner (central terms as in Android's XML files, guard tests, "Anforderung", "Mapping", OSCAL names in
  the assistants), engineering (syntax, the other words)
- **Amends:** ADR-0012 (language files), ADR-0052 (its guard test), ADR-0081 (actions of the homepage)
- **Decision IDs:** ADR-0083 (references ADR-0012, ADR-0052, ADR-0074, ADR-0081)

## Context

The language files repeated 156 texts, and the repetitions had drifted apart: a component-definition had two German names, a
control four (Control, Kontrolle, Anforderung, Anforderungen), an assessment plan two. Who learns OSCAL with TALOS needs one.

## Decision

### 1. Terms and references
- There is still one file per language. Its first entries, `term_*`, are the **glossary**; then come texts used in several
  places, `common_*`; then the rest.
- Every other text **refers** to them, as Android does with `@string/…`:

| Written | Becomes |
|---|---|
| `"@common_title"` | the text of that entry |
| `"New {@profile}"` | the term within a text |
| `"{@^profiles} and …"` | the same with a capital letter |

- Singular and plural are two terms. A German compound cannot hold a reference ("Basisprofil"); it is written out.
- `resolveTexts` (`src/shared/locales.ts`) replaces the references once, when a language is loaded. A wrong one throws.

### 2. The words

| English | German | Not |
|---|---|---|
| control | **Anforderung** *(PO)* | Kontrolle, Control |
| mapping | **Mapping** *(PO)* | Zuordnung |
| component-definition | Komponentendefinition | component definition, Component-Definition |
| system security plan, SSP | System-Sicherheitsplan, der SSP | security concept, Sicherheitskonzept |
| assessment, assessment plan, assessment results | Prüfung, Prüfplan, Prüfergebnisse | Bewertung… |
| workspace | Arbeitsbereich | Workspace |
| remarks | Bemerkungen | Anmerkungen |

"Requirement" is "Anforderung" too, as in BSI's own texts.

### 3. OSCAL names teach
Assistants keep the OSCAL name of what they create ("Component-definition creation assistant"); their first sentence says what
that is ("… is a template for a solution"). An action on the homepage says what one does and, below, what one gets: "Make a
solution template", *Component-definition*.

## Consequences

**Positive:** a term is changed in one line; a wrong or repeated word fails a test, which names the reference to use.
**Negative:** a text with references is harder to read in the file; grammar around a changed term still needs a look.

## Tests
TEST-TERMS-01: references resolve; a term is written only in the glossary; no text twice; replaced words do not come back; the
same text in one language is the same in the other; no unused text; no ADR or test id in what users see (ADR-0052).
