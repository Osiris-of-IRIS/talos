# ADR-0068: Assessment Information — One Editor for Plans and Profiles, Own Objectives, Tasks and Terms

- **Status:** Approved
  — amended by ADR-0099 (§3: one field for who is responsible)
- **Date:** 2026-12-22
- **Deciders:** Product owner (2026-12-22: shared, reusable assessment information, aligned between plans and
  profiles; a profile's objective wins, the catalog's stays visible; tasks with title, type, description,
  timing, dependencies and roles), engineering (marked)
- **Amended:** 2026-12-22 (PO): §3 tasks name their subjects
- **Amends:** ADR-0057 §2 (precedence, edits), §4 (bootstrap re-run), ADR-0047 §6 (Modify tab)
- **Decision IDs:** ADR-0068 (references ADR-0025, ADR-0040, ADR-0050, ADR-0055, ADR-0057)

## Context

A plan's objective and methods could be edited only in the plan, for one run. BSI's datamodel (§2.7) also
describes how to check (the prose of `assessment-method`) and what to look at (its `assessment-objects`):
TALOS did not show them, and editing a row deleted them.

## Decision

### 1. One set of functions and fields
Assessment information is a control's `assessment-objective` and `assessment-method` parts everywhere.
`src/models/assessmentParts.ts` edits them, `src/features/shared/assessment/AssessmentFields.tsx` shows and
edits them: objective, methods, and per method instruction ("How") and objects ("What"). Plans, a profile's
Modify tab and (read-only) results use both. *(engineering)* An edit changes only what it names; everything
else in the parts is kept, except that a new objective text replaces its sub-objectives, which are shown as part
of it. Objective and methods each come from the first source that has them, so a source with only instructions
keeps them; the table names the strongest source involved.

### 2. A profile's own assessment information
The Modify tab shows per control what a new plan would use and where it comes from. An edit makes all of it the
profile's own, stored as an alter (`adds`, position `ending`). The catalog's stays in the control; the
profile's wins in every new plan. "Use the source's again" drops it. *(engineering)*
- Own parts get ids the catalog does not use, else they would count as the catalog's.
- Parts an *imported profile* gave the control are removed by id, else both profiles' would count.
- Own parts replace generated ones, and a bootstrap re-run generates none next to them.

### 3. Plan editor
- **Controls:** controls of the SSP that are still required (ADR-0055) and not in the plan can be added; their
  information follows the precedence again.
- **Tasks:** title, type (action, milestone), description, timing (a date, a period, or regularly), what comes
  before, and responsible roles from the metadata. *(engineering)* Dependencies cannot form a circle; removing a
  task removes the dependencies on it; an incomplete timing is not written. Subtasks and linked activities are
  kept, with a note that they exist.
- **Subjects of a task** (PO 2026-12-22): all components, all inventory items, or single ones of the SSP, by name. A
  task without subjects covers everything in the plan's scope, and says so. *(engineering)* OSCAL treats what the
  plan does not name as out of scope, so a choice outside it is added to the plan's subjects; taking it back does not
  shrink them. A subject the SSP no longer has is marked and can be unchecked. Other subject types and exclusions
  are kept. (`src/models/assessmentSubjects.ts`)
- **Terms and conditions:** entries of the kinds OSCAL names, with a text.

## Consequences

**Positive:** assessment knowledge is written once, in the profile, and reused in every plan; assessors see how
to check while recording results.
**Negative:** plans keep their copy, so a later change in the profile reaches only new plans. Two imported
profiles that both write assessment information for one control still count together. BSI's vocabulary of
eleven further methods (`assessment.csv`) is not published yet.

## Tests
TEST-AP-06 (editing, precedence, own parts), TEST-AP-07 (fields in profile and plan), TEST-AP-08 (controls,
tasks, terms), TEST-AP-09 (editor and read page), TEST-AP-10 (subjects of tasks), TEST-AP-05 (E2E).
