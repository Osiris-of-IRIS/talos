# ADR-0066: OSCAL Expert Option

- **Status:** Approved — amended by ADR-0081 (background information in general), ADR-0084 (explanations beside documents, tabs, assistants and fields)
- **Date:** 2026-12-21
- **Deciders:** Product owner (todo "OSCAL expert option in settings"; plan and Q5–Q6 approved 2026-12-21)
- **Amends:** ADR-0040 §5 (badges), ADR-0041 (one setting), ADR-0061 §5 (findings dialog and tab)
- **Decision IDs:** ADR-0066

## Context

Most users manage cybersecurity compliance and do not know OSCAL. "✓ OSCAL 1.2.3 compliant" on every document
and BSI's rules for file authors mean nothing to them; a few users want to see these states.

## Decision

The setting `expert.showOscalDetails` (settings page, settings file) is **off** by default, also for existing
users and older settings files (the settings version stays 1: a missing key takes its default).

| | Off | On |
|---|---|---|
| Compliance badge: compliant, warnings, checking, unchecked | hidden | shown |
| Compliance badge: **not compliant** | shown | shown |
| Explanations of OSCAL (ADR-0081, ADR-0084) | hidden | shown |
| "BSI rules" tab and the findings dialog after an import | hidden | shown |

"Not compliant" stays because the compliance gate refuses such a document (ADR-0040 §6): without the badge
a user is blocked and cannot see why. Only the display changes. Checks, the gate, drafts on export and stored
BSI findings work the same, so switching the option on shows findings of earlier imports.

## Consequences

**Positive:** quieter pages for most users. **Negative:** a missing creator (a warning) is no longer visible on
lists with the option off; the metadata editor still says so.

## Tests
TEST-USET-05 (setting), TEST-EXPERT-01 (badges, tab, dialog), TEST-EXPERT-02 (E2E).
