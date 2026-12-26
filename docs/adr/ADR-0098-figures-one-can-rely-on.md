# ADR-0098: Figures One Can Rely On — What a System Has to Meet

- **Status:** Approved
  — amended by ADR-0110 (the need of a system comes from the processes)
- **Date:** 2026-12-24
- **Deciders:** Product owner (package A of the framework review; answers of 2026-12-24), engineering (marked)
- **Amends:** ADR-0034 (coverage), ADR-0035 (threats), ADR-0073 (other standards), ADR-0076, ADR-0079
- **Decision IDs:** ADR-0098 (references ADR-0055, ADR-0060, ADR-0097)

## Context

Reviews from the view of BSI-Standard 300-1, NIST SP 800-53 and ISO/IEC 27001 used TALOS for a whole ISMS. Several figures said more than
was true: removing a control improved the percentage, optional controls counted like duties, "Risk Coverage" could never reach "covered",
and a failed audit did not show in the compliance with other standards.

## Decision

`src/data/sspRequirements.ts` answers for one SSP what applies, what is additional and what is missing. All figures ask it.

1. **What the baseline asks for and the SSP lacks counts as open (PO).** The page of the SSP names it and adds it in one click; the
   dashboard says how many. *(engineering)* Withdrawn controls are not asked for. Without the profile or its catalog TALOS claims nothing.
2. **The security level decides what the main figure counts (PO), not the modal verb.** "normal-SdT" counts; "erhöht" has a figure of its
   own. When the protection need of the system is higher than normal, "erhöht" counts as well, except "KANN". Controls without a level
   (NIST, ISO) count. *(engineering)* An unknown category counts as higher than normal, so nothing is left out by mistake. The
   bootstrap gives the ISMS the highest need of its assets. An additional control that currently fails an audit stays visible
   (as ADR-0079 §1). Without the catalog the level is unknown, and all controls count.
3. **"Not applicable" needs a reason (PO):** in the remarks of the status or in the description. Until then the control is "unspecified".
4. **Descriptions per statement count and are shown (PO).** *(engineering)* If only some statements are described, the control is at most
   partial. Editing them comes later (ADR-0017).
5. **Threats Addressed (PO),** once "Risk Coverage": only controls the SSP has to meet count, and what failed the last audit is not met. An
   SSP without any threat (NIST, ISO) is left out of the average. The text says that this is no risk assessment. The coverage of other
   standards calls a control "not satisfied in the last audit"; its counterpart is then covered partly at most.
   *(engineering)* A failure stands until the next audit, however old it is. "Alternative" meets a control, but not beside a component that
   is only partial; the ranking of ADR-0034 is unchanged.

## Consequences

**Positive:** no figure improves by leaving something out. **Negative:** percentages differ from v0.54.0; the example shows 70 instead of 68 %
once the catalog is loaded, because five optional controls of the server room are now apart.

BSI's catalog has three controls of level "erhöht" with "SOLLTE" (BES.1.4, DET.4.13.1, REA.2.5), the others have "KANN". Reported to the PO.

## Tests
TEST-SSPREQ-01 (what applies, levels, missing), TEST-SSPSTATE-01/02 (status, page), TEST-DASH-01/02/03/06, TEST-MAPUSE-03, TEST-HONEST-E2E-01.
Mutation check (2026-12-24): 13 mutations of package A; one survived and got a test.
