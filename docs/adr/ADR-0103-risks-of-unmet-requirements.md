# ADR-0103: Risks of Unmet Requirements — Classified, Analysed, and Approved by the Management

- **Status:** Approved
- **Date:** 2026-12-25
- **Deciders:** Product owner (plan of I3 step 1, Q1–Q5 "as recommended"; management = `authorizing-official`), engineering (marked)
- **Amends:** ADR-0101 (§5: who accepts the risk of a SOLLTE), ADR-0099 (name of a role), ADR-0063 (example)
- **Decision IDs:** ADR-0103 (references ADR-0040, ADR-0044, ADR-0092, ADR-0098, ADR-0100)

## Context

BSI-Standard 300-1 (v1.0, 2026-10-20) treats an unmet SOLLTE in two ways: planned, it needs a reason and the management bears what remains (2.11, 4.1.2);
never to be met, it needs a risk analysis and the approval of the management (annex 3, 17, 30, 34). In TALOS anybody could accept any risk but that of a MUSS.

## Decision

1. **Each open action for a SOLLTE is classified (PO):** *not yet met*, with a reason and a day, or *will not be met*, with a reason. Several at once. KANN needs
   nothing. A MUSS is named for information (4.1.1), never approved.
2. **What will not be met is analysed (PO):** threats of the control, what can happen, likelihood, impact, level, treatment, measures, risk owner. Then it is submitted.
3. **Fixed scales for now (PO):** four grades each and the matrix of BSI 200-3 (tables 8 and 9, figure 3). An institution's own come with the risk register.
4. **The management decides (PO):** it approves, or sends back with a reason. What is not yet met can be approved together, until its due date, and stays open; what will not
   be met one by one, until a day (twelve months suggested), and then counts as an accepted risk (ADR-0101 §5). A link to the signed decision is optional; its absence is shown.
   TALOS has no sign-in: it records an approval, it does not prove it, and says so.
5. **An approval holds for what was approved** *(engineering)*: it lapses when the due date moves later, when the control is classified again, or when the action was closed and opened again. While
   a renewal is asked for, the running one holds. When the control has become a MUSS, TALOS says so and offers to open the action again.
6. **Accepted before without the management (PO):** holds until its end, listed as "approval missing".
7. **Only for a SOLLTE of BSI (PO).** For NIST and ISO, and for a KANN, the risk owner or the management accepts, in one step as before.
8. **One page per POA&M** *(engineering)*: `#/poams/<uuid>/risks`, as a system has one POA&M and an uploaded one may name no system. It saves at once. POA&M and SSP show what waits.
9. **In OSCAL** *(engineering)*: `threat-ids`, `characterizations` (facets in the namespace of TALOS), `remediations` with the NIST property `type`, `deviation-requested`, and the `risk-log`.
   Two TALOS properties on log entries: `non-fulfilment` (`temporary`, `permanent`) and `management-decision` (`approved`, `returned`). The step is worked out, never stored.
10. **Programs can neither classify nor approve** (ADR-0092): there is no operation for it.
11. **`authorizing-official` is called "Institutionsleitung" (PO)**, in English "Management (authorizing official)".

## BSI 300-1, annex 3: where TALOS stands

✓ supported · ◐ in part · — missing, planned for step 2 (risk register, todo I3). For risks of unmet controls; risks from processes and assets come with step 2.

| # | Criterion | State |
|---|---|---|
| 1–4 | Method for assessing and treating, documented | — a document of the institution; no place for it yet |
| 5 | Roles | ◐ risk owner and management exist, their powers are not described |
| 6 | Criteria for assessing | ◐ fixed scales (§3) |
| 7, 8 | Risk appetite, acceptance criteria | — |
| 9 | Management authorizes method, roles, criteria, appetite | — |
| 10 | Basis for finding risks | ◐ elementary threats |
| 11 | What is examined | ◐ the system of the POA&M |
| 12 | Measures in place are considered | ◐ asked for in the form |
| 13 | Risks of processes and critical assets | — |
| 14 | Protection goals of each risk | — |
| 15 | Risk register | ◐ id, description, level, owner, treatment, measures; no goals, no priority |
| 16 | Risk owner | ✓ |
| 17 | Threats of a SOLLTE that will not be met | ✓ BSI names none for 18 of 637 |
| 18–20 | Likelihood, impact, level | ◐ with fixed scales; no reason for the impact |
| 21, 22 | Priority; comparison with the acceptance criteria | — |
| 23 | Treatment option | ✓ |
| 24, 25 | Measures, tied to their risk | ✓ |
| 26 | Again, if the criteria are not met | ◐ sent back by hand |
| 27, 30 | Management authorizes exceptions and what remains | ◐ what remains is not rated by itself |
| 28, 29 | Accepted for a time, documented | ✓ |
| 31 | Risk owner authorizes the plan of measures | — |
| 32, 33 | High protection need; assets not covered | — |
| 34 | Analysis of a SOLLTE that will not be met | ✓ |
| 35 | Yearly review | ◐ an approval ends; no review of the whole |

**Added 2026-12-26 (v0.62.1, bugs):** a new day for a single action, or for one the management sent back, replaces the old one also when that is ahead; among several the old one stays.
A request that is taken back is an entry in the log, so that an acceptance before it does not come back.

**Added 2026-12-26 (ADR-0110):** two rows above said more than was true: the form asks for no reason for the impact (19), and nobody rates what remains after the treatment (30). Both come with the risk register.

## Consequences

**Positive:** what the management has to decide is one list per system. **Negative:** hundreds of SOLLTE can be open at first; filters and "select all" help. The texts in
the log are English (open ticket).

## Tests
TEST-RISK-01 (steps, approvals, what makes them lapse), TEST-RISK-02 (matrix), TEST-RISK-03 (pages), TEST-RISK-E2E-01, TEST-ACT-01, TEST-EXDOC-01 (example).
Mutation check (2026-12-25): 16 mutations; three survived: two showed code that was not needed, one got a test.
