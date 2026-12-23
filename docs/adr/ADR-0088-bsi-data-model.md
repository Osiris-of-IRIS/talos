# ADR-0088: BSI's Data Model — the Missing Scope Fields, Unique Ids, Released OSCAL Versions

- **Status:** Approved
- **Date:** 2026-12-23
- **Deciders:** Product owner (scope of the ticket, namespace stays, resolved catalogs may repeat ids), engineering (marked)
- **Amends:** ADR-0007 (versions NIST never released), ADR-0040 §1a (one more rule), ADR-0069 (more scope fields)
- **Decision IDs:** ADR-0088 (references ADR-0045, ADR-0046, ADR-0061, ADR-0069)

## Context

BSI has published its data model (`documentation/datamodel`, read @ `6d4a2b8`). Compared with TALOS:

| BSI | TALOS before | Now |
|---|---|---|
| Validate imports with the overlay schema, always the latest | done (ADR-0061) | — |
| `language`, `keywords` in BSI's namespace | TALOS's namespace (ADR-0045) | **stays** (PO): these are TALOS's files, and BSI will relax the rule |
| Profile: `scope_security_level`, `scope-target-objects`, `chapters-structure` | only kept | §1, §2 |
| Component-definition: `scope`, its reference catalog | only kept | §3 |
| UUIDs and ids occur once in a document | not checked | §4 |
| `oscal-version` is a released one | any 1.x | §5 |

## Decision

1. **Security level and target objects** are edited in a profile's scope. BSI does not allow them in component-definitions, so they
   are not offered there. The profile assistant fills in the target objects chosen for the selection of controls, a BSI-style
   bootstrap run the category of each profile it makes (PO), unless there is something already. The profile of the ISMS has none.
2. **`chapters-structure`** follows the structure of the groups when a profile is saved, but only if the profile uses BSI's
   properties already *(engineering)*. Any other profile stays free of them, and so of BSI's rules.
3. **The reference catalog** is chosen among the sources of the component-definition's controls.
4. **An id that occurs twice is a warning**, as a reference to it is ambiguous. It never blocks. **Resolved catalogs may repeat ids
   (PO)** and are left out. *(engineering)* BSI's files do not say that they are resolved, but they keep the document-id of their
   profile; TALOS looks for it in the library index and the workspace. The library path and NIST's `source-profile` and
   `resolution-tool` count as well. An uploaded resolved catalog without any of these is taken for a source and gets the warning.
5. **A 1.x version that NIST never released** gets a warning of its own on import: it is a mistake, or newer than this TALOS.

## Consequences

**Positive:** profiles can carry everything BSI recommends; BSI's own overlay accepts what TALOS writes (tested).
**Negative:** the list of OSCAL releases has to be extended together with the authoring version.

**Not done, suggested:** `config-commands` on requirements, BSI's product taxonomy (its vocabularies are not published yet), a
checklist for submitting a document to BSI.

## Tests
TEST-SCOPE-01/02, TEST-BOOTSTRAP-07/08, TEST-TAILOR-01 (structure), TEST-TALOSRULE-03 (ids, resolved catalogs), TEST-VER-01 (versions),
TEST-CDEF-CAP-01 (reference catalog), TEST-CDEF-CAP-E2E-01.
