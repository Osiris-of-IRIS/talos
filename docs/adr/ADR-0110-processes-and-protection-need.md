# ADR-0110: Business Processes and Protection Need, Passed on to Assets

- **Status:** Approved — amended by ADR-0114 (approval of the need)
- **Date:** 2026-12-26
- **Deciders:** Product owner (plan of I3 step 2 with C2, Q1–Q8 "as recommended"), engineering (marked)
- **Amends:** ADR-0004 (two stores), ADR-0026 §2 (columns of `assets.csv`), ADR-0081 §6 (environment file), ADR-0098 §2 (where the need of a system comes from)
- **Decision IDs:** ADR-0110 (references ADR-0042, ADR-0053, ADR-0056, ADR-0091, ADR-0103, ADR-0108)

## Context

BSI-Standard 300-1 starts with the business processes (2.5, annex 2): each has a protection need for confidentiality, integrity and availability (2.6), and
the assets it needs get the matching requirements (3.4.2). TALOS had one text per asset, typed by hand. NIST asks for the impact per information type (FIPS 199).
OSCAL has `security-impact-level` for a system and an impact for each information type, but nothing for a process.

## Decision

1. **A list of its own for processes (PO)**, beside the assets: as assets they would have no target-object category in any run. Fields as in annex 2: id, name, responsible,
   purpose, assets; and information types, need with reasons, order of work. Stores `businessProcesses` and `informationRatings`, part of the environment file; processes also as CSV. Programs cannot read them.
2. **Two levels for a process, three for information (PO):** BSI's "normal" and "hoch"; low, moderate and high of FIPS 199. The texts in the asset list stay as they are.
3. **TALOS proposes the need from the information types, a person decides (PO).** Moderate and high propose "high", as FIPS calls moderate "serious" and BSI calls normal "limited".
   There is no official mapping. *(engineering)* "Normal" is only proposed when all types are rated for the goal. "High" needs a reason, and so does "normal" against the proposal.
4. **Passed on along "runs on" and "located in" (PO)**, not through network connections: a network that matters is named at the process. For each goal the highest need of all processes counts.
   *(engineering)* Only a decided need is passed on. What an asset says itself is not passed on to others.
5. **Nothing changes until the user takes it over (PO).** An asset can stay lower, with a reason; then it does not pass the need on either. *(engineering)* That holds per goal, and is an own field of the asset:
   when another goal becomes high, TALOS asks again. An asset that is higher than its processes ask for, also when only its text says so, is shown and can be lowered. An asset no process needs is left alone.
6. **In the asset** *(engineering)*: `confidentiality`, `integrity`, `availability`, `needKept`, `needReason`. The text of the protection need only becomes "hoch" when it was not high, and "normal" only when all goals were lowered.
7. **In the SSP** *(engineering)*: `security-impact-level` with BSI's words when all three goals of its asset are known; else the highest FIPS 199 levels when all its information types are rated.
   `security-sensitivity-level` follows the asset, and that of the SSPs of the ISMS and of all information is raised with the highest asset. Information types get `base` (`fips-199-…`); `selected` and its reason
   stay. A bootstrap run writes this too; for existing SSPs the page names those that say something else and updates them on a click.

Rejected: writing at once (in the example many PCs would become "high" through one mail program); processes as components of the SSP of the ISMS (nothing would read them, and a rename would need a new version).

## Consequences

**Positive:** the protection need has a source and a reason, and the risk register (I3 step 2) knows which processes need an analysis.
**Negative:** percentages hardly move, since controls of level "erhöht" are optional but for three. The management approves the need since v0.68.0 (ADR-0114 §2). A comma can not be part of the name of an information type (ADR-0056). A new upload of the asset list replaces the need per goal too, unless its columns have it.

## Tests
TEST-NEED-01 (processes, CSV, proposals), TEST-NEED-02 (passing on), TEST-NEED-03 (SSPs, storage, runs), TEST-NEED-04 (pages), TEST-NEED-E2E-01.
Mutation check (2026-12-26): 16 mutations; four survived: all got a test, and one showed that an asset could say "hoch" with three normal goals.
