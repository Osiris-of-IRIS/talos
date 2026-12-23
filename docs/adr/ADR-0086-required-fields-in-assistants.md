# ADR-0086: Required and Optional Fields in the Profile Assistant

- **Status:** Approved
- **Date:** 2026-12-23
- **Deciders:** Product owner (which fields, only in the assistant), engineering (marked)
- **Amends:** ADR-0019 (a missing creator blocks here), ADR-0032 §4 (assistant), ADR-0069 (scope fields in one group)
- **Decision IDs:** ADR-0086 (references ADR-0019, ADR-0040, ADR-0082, ADR-0085)

## Context

The assistant showed all metadata fields alike. Nobody could tell what is needed, and the three scope fields were scattered over
the grid. A profile without remarks or creator could be created and was then flagged elsewhere.

## Decision

1. **Required (PO):** title, remarks, a responsible party as creator (name and email address, ADR-0019) and the source. "Create"
   waits for them, and a line above it names what is missing.
2. **Everything else says "(optional)" (PO)**, on the field (`<Field optional>`) or on its group.
3. **Only here (PO).** The editor stays friendly to drafts: there a missing creator remains a warning.
4. **Layout:** fields stand in even rows; the scope is a group of its own, in the editors as well.
5. *(engineering)* The parties are not called optional, as the creator is one of them.

## Consequences

**Positive:** what the assistant creates is complete. With a creator in the settings only title, remarks and source are left to do.
**Negative:** without one, the assistant takes a few more clicks.

## Tests
TEST-PROF-06 (missing fields, marks, groups), `tests/e2e/profiles.spec.ts`.
