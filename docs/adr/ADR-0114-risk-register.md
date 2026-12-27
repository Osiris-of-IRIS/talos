# ADR-0114: A Risk Register, with the Method of the Institution

- **Status:** Approved — amended by ADR-0115 (the dashboard filters the register)
- **Date:** 2026-12-27
- **Deciders:** Product owner (plan of I3 step 2, Q1–Q8 "as recommended", 2026-12-26), engineering (marked)
- **Amends:** ADR-0103 (§2 and §3: what an analysis asks for, own scales), ADR-0101 (items that are no control), ADR-0110 (approval of the need), ADR-0090 (reminder)
- **Decision IDs:** ADR-0114 (references ADR-0035, ADR-0044, ADR-0053, ADR-0092, ADR-0100)

## Context

BSI-Standard 300-1 (v1.0, 2026-10-20) asks for one procedure that the management authorizes (annex 3, 1–10), a risk analysis for each process with a high need (32) and
each asset its categories do not cover (33), and one register (15). TALOS only had risks of unmet SOLLTE, with fixed scales, no reason for the impact (19) and no rating of what remains (30).

## Decision

1. **The method is in the SSP of the ISMS (PO)**: texts on procedure, roles, basis, appetite and acceptance; four grades each, whose names, criteria and matrix can change; and the highest level that is
   acceptable. Without such an SSP the user chooses one. TALOS proposes all of it after BSI 200-3. *(engineering)* One TALOS property per text, grade and row in `system-characteristics`. A matrix where more impact means less risk is refused.
2. **The management approves the method, and the protection need of the processes with their order (PO; 2.10).** *(engineering)* OSCAL's `metadata.actions`, with a hash of the content: after a change, or a year, TALOS asks again.
   As processes are in no OSCAL document, the approval lists them.
3. **One register (PO)**: risks of processes and assets, controls that will not be met, other accepted risks. New ones are items of the POA&M of that SSP, with a number (`R-001`). *(engineering)* A SOLLTE that is only not met *yet* is not in it (4.1.2).
   An analysed risk stays in it when its catalog is missing.
4. **Drafts (PO):** for a process with a high need TALOS lists the elementary threats to those goals, first those with unmet controls on its assets and what these run on or stand in. Each chosen one becomes a risk with everything but likelihood
   and impact; its owner is that of the process (4.2.1). Which goals a threat concerns is from BSI 200-3, table 1, as BSI's file does not say. *(engineering)* An asset is "not covered" when its type has no category or its SSPs have no control, not when it only has no SSP yet.
5. **The analysis (PO), the same for controls:** goals, measures in place, a reason for the impact, a second rating for what remains, a priority. The risk owner authorizes the measures when submitting them (31).
6. **The management approves what remains, until a day (PO).** Above the limit that is an exception and needs a reason (27). *(engineering)* Then the measures are still open and become overdue; once they are done, what remains counts as accepted until that day. After it the risk is reviewed (35), and the
   browser notification of overdue items reminds of it.
7. **Only the register changes these risks** *(engineering)*: the table of the POA&M shows them with a link. Programs cannot decide (ADR-0092).
8. **In OSCAL** *(engineering)*: facets with the state `initial` or `adjusted`, `mitigating-factors`, the NIST property `priority`, `threat-ids`, `remediations`, `risk-log`. Where a risk stands is worked out, never stored.

Ratings keep their level when the matrix changes. Not included: risks drafted by AI, quantitative ratings.

**Added 2026-12-27 (v0.70.0, PO):** a submission remembers the protection need of its process or asset (`subject-need` in the log). When it has changed, the register, the risk and the page of the processes say so, and
which goal. Submitting it again settles it. TALOS changes nothing by itself, and says nothing about risks submitted before this version. Other major changes are up to the user.

## Consequences

**Positive:** all 35 criteria of annex 3 have a place (table in ADR-0103). **Negative:** analyses from before v0.68.0 lack the new parts until they are submitted again. A process that is deleted leaves its risks behind; the page says so.
TALOS has no sign-in: it records approvals, it does not prove them.

## Tests
TEST-REG-01 (method, approvals, threats and goals), TEST-REG-02 (steps of a risk), TEST-REG-03 (what is missing, proposals), TEST-REG-04 (pages, reminder), TEST-REG-E2E-01, TEST-RISK-01, TEST-RISK-03.
Mutation check (2026-12-27): 24 mutations; eight survived and got tests. For the hint: 6 mutations; two survived and got tests.
