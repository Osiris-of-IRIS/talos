# ADR-0107: Suggested Roles for BSI's Practices

- **Status:** Approved
- **Date:** 2026-12-25
- **Deciders:** Product owner (feedback of users, item 6; answers to Q4 and Q5, "as recommended"), engineering (marked)
- **Amends:** ADR-0063 (example), ADR-0099 §2 (step of the bootstrap)
- **Decision IDs:** ADR-0107 (references ADR-0099, ADR-0100)

## Context

BSI asks for each practice who does its tasks. In the example 10 of 15 practices had nobody, and users with their own data started with none.

## Decision

1. **On a click only (PO):** "Use suggestions" fills the practices that have no role. It never changes one that has. The step says how many have a role, also while it is closed.
2. **Own roles first (PO):** a role of the user whose title fits ("IT-Betrieb" for KONF, "Einkaufsleitung" for BES), else the role of OSCAL that means the task. *(engineering)* Where
   neither exists (OSCAL has no role for personnel, buildings, purchasing or development), nothing is suggested. The table is `src/models/roleSuggestions.ts`.
3. **Example (PO):** all practices have a role but two. REA is a gap on purpose; DLS applies to services, and no SSP of the example is one.
4. **BSI only** *(engineering)*: NIST's families have no suggestions yet.

## Consequences

**Positive:** one click instead of ten lists. **Negative:** the titles are matched by words in German and English; other names are not recognized. A suggestion is no decision:
the user has to check it.

## Tests
TEST-RESP-07 (table), TEST-RESP-05 (step), TEST-EXDOC-01 (example), TEST-RESP-E2E-01.
