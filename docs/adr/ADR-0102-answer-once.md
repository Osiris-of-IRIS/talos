# ADR-0102: Answer Once, and Check What the Bootstrap Leaves Out

- **Status:** Approved
  — amended by ADR-0108 (§3: why a category does not apply is recorded)
- **Date:** 2026-12-25
- **Deciders:** Product owner (package B of the framework review, 2026-12-24; answers to Q7 and Q8, "all as recommended"), engineering (marked)
- **Amends:** ADR-0026 (result of a run), ADR-0028 (prefilled description), ADR-0037 §5 (creates missing links)
- **Decision IDs:** ADR-0102 (references ADR-0040, ADR-0051, ADR-0055, ADR-0063)

## Context

A policy is described once in a component-definition, but each SSP had to repeat it control by control. "Apply to…" skipped every SSP that had not linked
the component yet. And a control whose category no asset has was in no SSP, without a word: 146 controls in the example.

## Decision

1. **Component-definitions fill SSPs (PO).** The editor of an SSP says how many of its controls the definitions of its components describe, and takes over
   what the user selects. *(engineering)* Only for controls the SSP has and still needs, and only where the description is empty. Values are taken for parameters the profile
   leaves open; descriptions of statements go into the one of the control. Roles come along, people do not: they are those of the author.
   **The status stays open** unless the user chooses one for all (PO): the definition says how a control is met, not that it is met here. An existing status stays.
2. **"Apply to…" creates what is missing (PO):** the link between control and component, and the component as well. The preview says so before. **It never adds a
   control (PO)**: that is up to the baseline. *(engineering)* The component-definition has to be in the workspace and OSCAL-compliant (gate G2c).
3. **After a BSI-style run the assistant names the categories no asset has (PO)**, with their controls. *(engineering)* A control for several categories is
   covered by one of them. Nothing is stored: whether a category really does not apply is not recorded yet.

## Consequences

**Positive:** one description serves all systems. **Negative:** a later change of the definition does not reach what was taken over; the mark "Δ" of the component
(ADR-0023) only tells of its own text.

## Tests
TEST-FILL-01 (what is filled), TEST-FILL-02 (pages), TEST-SGRP-02 (links), TEST-BOOTSTRAP-01 (categories), TEST-FILL-E2E-01.
Mutation check (2026-12-25): 12 mutations of ADR-0102 and ADR-0058 §2a/§2b; one survived and got a test.
