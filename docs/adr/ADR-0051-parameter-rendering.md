# ADR-0051: Parameter Rendering — Full Statements, Value Precedence, Choices, Nested Params, Constraints

- **Status:** Approved
- **Date:** 2026-12-13
- **Deciders:** Product owner (Parameters ticket, answers of 2026-12-13 Q1–Q7: full OSCAL support,
  values per by-component, profile values read-only, choices only, full statements outside lists,
  component-definition editor unchanged, rendering first), engineering (marked)
- **Amends:** ADR-0016 §2/§3 (statement and param display), ADR-0050 §2 (set-parameters also merge
  constraints and guidelines)
- **Decision IDs:** ADR-0051 (references ADR-0009, ADR-0016, ADR-0050)

## Context

Statements showed only the first 180 characters of the top-level prose, without item lists or
markup, and a param showed `< values | label | id >`. The BSI library (analysed 2026-12-13) uses
labels, profile values and statement-replacing alters, and no choices, nested params or
constraints — but OSCAL content from elsewhere does, and the PO asked for full support (Q1).

## Decision

### 1. One resolver for a param's display (`src/models/paramResolution.ts`, pure)
For an inserted param the first of these that exists wins: the **by-component** set-parameter →
the **requirement's** set-parameter → the param's own **values** (catalog or, since ADR-0050, the
profile's) → its **choices** ("one of" / "one or more of") → its **label** as a placeholder → its id.
Each result carries its source so the UI can say where a value came from.

### 2. Choices and nested params
A choice may itself insert a param (`{{ insert: param, x }}`); it is resolved recursively with the
same layers. A cycle or a depth above 5 stops with the param's id. *(depth: engineering)*

### 3. Constraints and guidelines
`Parameter` and `ProfileSetParameter` gain `constraints` (`description`, `tests`) and `guidelines`
(`prose`); a set-parameter appends both (amends ADR-0050 §2). They are shown in the param's tooltip
with its usage and choices.

### 4. Full statement rendering *(HTML assembly: engineering)*
`<Statement>` renders every `statement` part with its nested items (their `label` prop, else id)
and the prose's markup (ADR-0009). Params are swapped for private-use placeholders before the
Markdown renderer runs and replaced by escaped `<span class="control-param">` afterwards, so markup
around an insert survives and no value can inject HTML.

### 5. Where (PO Q5)
`<ControlDisplay full>` uses `<Statement>`: catalog, profile and component-definition read pages,
the profile Modify tab, SSP requirements. Lists and pickers (control checklists, assistants) keep
the 180-character one-line statement.

## Consequences
**Positive:** BSI requirements read as full sentences with their values; one rendering path for
statement and tailored parts.
**Negative:** read pages get longer (rows stay collapsed where they were); statement HTML is built
as a string (safe by construction, covered by escaping tests).

## Tests
TEST-PARAM-01 (`tests/models/paramResolution.test.ts`), TEST-PARAM-02
(`tests/features/statementRendering.test.tsx`).
