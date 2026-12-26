# ADR-0111: Back-Matter Leads to Documents, and the Bootstrap Assistant in Two Steps

- **Status:** Approved
- **Date:** 2026-12-26
- **Deciders:** Product owner (feedback of users, second round, F4 and F7; answers Q3–Q5 "as recommended"; both follow-ups accepted the same day), engineering (marked)
- **Amends:** ADR-0026 (page of the assistant), ADR-0047 §4 (back-matter), ADR-0099 §2 (where roles are assigned)
- **Decision IDs:** ADR-0111 (references ADR-0040, ADR-0067, ADR-0086, ADR-0096, ADR-0106)

## Context

A back-matter entry often names a document the user has, such as the plan of an audit, but was plain text. And the bootstrap assistant was one
page that grew once style and source were chosen: what came next appeared below the screen.

The other tickets of this round amend the ADRs they concern: ADR-0008 (viewer), ADR-0063 (titles), ADR-0065 (mappings), ADR-0081 (order).

## Decision

### 1. Back-matter leads to the document
- An entry that names a document of the workspace shows a link to its page, with its title there and its type. **Nothing is written into the
  document** (PO): exports get portable references anyway (ADR-0067 §6).
- **A title alone is no link** (PO): different documents share titles. An earlier choice, an id, a library path or a file name is needed;
  where the reference needs an id (ADR-0067 §5), a path or file name is not enough either.
- **Several matches** (PO, follow-up): the entry says how many fit and offers "Resolve…". The choice is kept in the document as ADR-0067 §4 says; this is
  the only thing written, and only on a click. *(engineering)* A reference has the same checks there as elsewhere: compliance (ADR-0040) and no cycle of imports
  (`useReferenceAdmission`). Catalogs and library documents are read-only and only say how many fit.
- *(engineering)* What the document uses the entry for narrows the type, as BSI gives a profile and its catalog
  one document-id. Assets are not looked up: no entry names one; what looked like an asset in the example is its SSP.

### 2. The bootstrap assistant has two steps (PO)
1. **Methodology and source**, and "Next", which says what is missing (ADR-0086). Compliance (ADR-0040) and BSI's categories are checked here.
2. **Information types and responsibilities**, with the choice of step 1 above and "Generate" below.

- Going back keeps everything as long as the source stays. With another one the information types stay and the roles start again, as they belong
  to its practices; step 1 says so before (PO). They are there again when one comes back to the source (PO, follow-up); until a run or a reload they
  count as unsaved input (ADR-0096).
- *(engineering)* The step is in the address (`?step=2`), so "back" and "forward" of the browser work and ask nothing (ADR-0096). Without a
  choice, after a reload, it is step 1. A step starts at its heading, with the focus there.
- *(engineering)* The second click of a double-click on "Next" does not start a run: "Generate" can be right under the pointer.

## Consequences

**Positive:** one can follow an audit from its results to the plan and the SSP. Each step of the assistant fits one screen.
**Negative:** one more click for a run. Roles assigned for a source one does not use after all make TALOS ask before one leaves.

## Tests
TEST-BACKMATTER-01 to 03, TEST-BOOTSTRAP-15, TEST-FEEDBACK2-E2E-01. Mutation check (2026-12-26): 20 mutations of this ADR and the four amendments, all
caught; one only after a test was added (a single system needs an asset too).
