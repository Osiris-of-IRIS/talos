# ADR-0058: Assessment Results — One per Plan, Outcome per Control as Observation and Finding

- **Status:** Approved
  — amended by ADR-0099 (`origins` name who assessed); §2a and §2b added 2026-12-25
  — amended by ADR-0104 (what could not be checked; observations per objective)
- **Date:** 2026-12-20
- **Deciders:** Product owner (2026-12-20, ticket #11b: plan approval "generated from a plan; a table
  to record outcome, evidence and date per control"), engineering (mechanics, marked)
- **Decided by:** product owner (§1, §2 table contents), engineering (everything marked)
- **Amends:** ADR-0040 §6 (consumption point G10) and the schema list (assessment-results bundled);
  ADR-0044 (TALOS prop `assessed-control`)
- **Decision IDs:** ADR-0058 (references ADR-0045, ADR-0054, ADR-0057)

## Context

OSCAL Assessment Results import one assessment plan (`import-ap`) and hold one or more `result`s.
A result records what was observed (`observations`: description, methods, date collected, evidence)
and what was concluded (`findings`: target objective or statement, status `satisfied` /
`not-satisfied`, linked observations). Risks and POA&M items build on not-satisfied findings (#11c).

## Decision

### 1. Created from a plan (PO)
"Record results" on a plan creates one results document for it and opens its table; "Record results
for this run" on the plans list does so for every plan of the run **that has no results yet**
(engineering: a second document for one plan is created only on the plan's page, on purpose).
*(engineering)* The document copies the plan's objectives (`local-definitions`), reviewed controls and
run keyword (ADR-0057 §1), so it is self-contained and findings target the objectives by id; it is
titled "Results — <plan>" and holds one `result` (re-assessment = a new document; several results per
document are kept on import). Plans are a gated input (**G10**): only compliant plans get results.

### 2. One row per control (PO)
Outcome (**not assessed** / **satisfied** / **not satisfied**), evidence text, an optional evidence link
and the date. *(engineering)* An outcome writes one **observation** (evidence → `description`, link →
`relevant-evidence`, the plan row's methods, `UNKNOWN` if none, date → `collected`, midnight UTC) and
one **finding** (title = the control's label and title, target = its objective, else its statement,
status = the outcome, linked to the observation). Both carry the TALOS prop `assessed-control` (the
control id), which ties them to the row. "Not assessed" removes both. An outcome without a date gets
today's.

### 2a. How it was found out (added 2026-12-25, v0.58.0, PO)
The methods of the observation are those **really used**: the planned ones at first, changeable per row. A program says its method, else `UNKNOWN`; it stands as the
**origin** (`tool`, a component of the result) of what it found. *(engineering)* Editing a row keeps what the table does not show: further observations and evidence,
remarks, and the origin of a program. Before, a document from elsewhere lost them.

*(Added 2026-12-26, v0.62.1)* With another outcome the observations TALOS wrote per objective (ADR-0104 §3) go; those from elsewhere stay.

### 2b. Assessing one's own work (added 2026-12-25, PO)
The page names people who assessed controls they implement (role at the control, at its implementation or at the component). A hint only: PERS.2.3.3 says SOLLTE.
*(engineering)* The same uuid or the same name; a role without a person counts for everybody who has it.

### 3. Lists and counts *(engineering)*
The results list and read page show "n satisfied · n not satisfied · n not assessed"
(`resultSummary`), the input for the dashboard tile (#11d). Both assessment lists share the run filter
and run zip (`useRunFilter`).

## Consequences

**Positive:** results are valid OSCAL at every step and readable by other tools; POA&M (#11c) can take
its items from not-satisfied findings; the dashboard can count per SSP through result → plan → SSP.
**Negative:** a plan changed after its results were created is not reflected in them (they keep their
copy); one evidence link per control (more can be added as back-matter or links by hand).

## Tests
TEST-AR-01 (creation, rows, observation + finding, summary, schema validity), TEST-AR-02 (pages:
record from a plan, gate G10, run recording without duplicates, editor, list), TEST-AR-03 (E2E),
TEST-EVID-01 (methods, tool, own work), TEST-SCHEMA-01/02 (schema vendoring, golden fixtures).
