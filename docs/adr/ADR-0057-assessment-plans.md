# ADR-0057: Assessment Plans — One per SSP, Tagged Runs, Objectives by Precedence, Generated Objectives

- **Status:** Approved
- **Amended by:** [ADR-0068](ADR-0068-assessment-information.md) (§2, §4: shared editing, own objectives in profiles)
- **Date:** 2026-12-20
- **Deciders:** Product owner (2026-12-20, ticket #11a: Q1, Q3, Q4 and the follow-up answers), engineering (mechanics, marked)
- **Decided by:** product owner (§1, §2, §3 mapping, §4 rule, §6 scope), engineering (everything marked)
- **Amends:** ADR-0040 §6 (consumption point G9) and the schema list (assessment-plan bundled);
  ADR-0044 (two TALOS props); ADR-0053 (bootstrap profiles carry generated objectives)
- **Decision IDs:** ADR-0057 (references ADR-0003, ADR-0037, ADR-0045, ADR-0050, ADR-0054, ADR-0055)

## Context

The mission's assessment layer starts with OSCAL Assessment Plans "based on SSPs". OSCAL 1.2.3 lets a
plan import exactly one SSP and requires only the reviewed controls; objectives and methods are
optional, and a finding can target a control statement instead of an objective. A plan may define
its own objectives (`local-definitions/objectives-and-methods`, "a local definition of a control
objective for this assessment", catalog syntax). BSI's datamodel (§2.7) describes
`assessment-objective` and `assessment-method` parts with a `method` prop EXAMINE / INTERVIEW / TEST
in the RMF namespace, but none of BSI's catalogs carries them yet.

## Decision

### 1. One plan per SSP, runs tagged by keyword (PO Q1)
A scope of several SSPs gives one plan per SSP. Every plan of a run carries the run's keyword
(ADR-0045 `keywords`); the list filters by it and downloads every assessment-layer artifact with it as
one zip (results and POA&Ms join once #11b/c exist). *(engineering)* The keyword defaults to the run
title; plans are titled "<run> — <SSP>".

### 2. Objectives and methods by precedence (PO)
For every assessed control the plan keeps one local objective, copied from the first source that has
one: **manual** (edited in the plan) → **profile** (authored, added by the SSP's baseline) →
**catalog** (authored) → **generated**. The TALOS prop `objective-source` records which; the table
shows it. *(engineering)* Copying keeps a plan self-contained for results (#11b) and other tools; a
part is "from the profile" when the catalog's control does not have its id. A source objective
without a method part gets the generated method (§3).

### 3. Generated objectives (PO)
Objective = the control's statement, parameters resolved. Method = by the type of the statement's
BSI action word: policy → EXAMINE; process-procedure → EXAMINE + INTERVIEW; software → TEST;
hardware → TEST + EXAMINE; no action word or an unknown one → EXAMINE. Generated parts carry the
TALOS prop `generated-by` (`action-word` | `default`) and always rank last.
*(engineering)* The action-word types are bundled from BSI's `action_words.csv` (column `Typ`,
CC-BY-SA-4.0) in `src/data/bsiActionWordTypes.json` with the upstream commit; regenerate it when BSI
changes the vocabulary (follow-up: load it live like the other namespaces, ADR-0039).

### 4. Bootstrap profiles carry generated objectives (PO)
When the bootstrap writes a baseline profile, every selected catalog control without authored
objectives gets the generated parts as an alter (`adds`, position `ending`). A re-run first removes
every marked part, then adds them again where still needed — so controls that meanwhile have their
own objectives lose the generated ones, and the user's own alters stay
(`withGeneratedAssessmentAlters`, idempotent). Plans from other profiles get the same fallback at
generation time (§2).

### 5. Removed and withdrawn controls
Not assessed (ADR-0055); the assistant shows how many were left out.

### 6. Assistant scope and filters (PO, todo #11)
> **Amended 2026-12-21 by ADR-0063:** the component-definition filter resolves each component's source.

SSPs: one SSP, an SSP group with its subgroups (ADR-0037), all SSPs of an asset type, or all. Controls
(optional): of a catalog or profile — for a profile with or without the controls inherited through
imported profiles (`resolveProfileControlOrigins`) —, assessment methods, objective ids, responsible
roles (requirement or by-component), BSI action words, component-definitions (by-components of
components imported from them). Several filters must all match; within one filter any value does.
*(engineering)* SSPs are a gated input (**G9**, ADR-0040 §6): the preview shows a non-compliant SSP
with its compliance badge and plans only compliant ones; the gate is re-checked when the plans are
written.

### 7. Validation *(engineering)*
The NIST 1.2.3 assessment-plan schema is vendored like the others (`schemas/oscal/1.2.3/`,
sha256-pinned, lazy validator chunk). Generated plans are schema-valid by construction; an SSP with no
control in scope gets no plan (OSCAL requires one reviewed control), and the editor cannot remove a
plan's last control. Assessment results and POA&M schemas follow with #11b/c.

## Consequences

**Positive:** plans work with every catalog today and pick up BSI's objectives automatically once
published; edits are visible as such; a run is one keyword away from a zip.
**Negative:** bootstrap profiles grow by two parts per control (about 2,000 parts for Grundschutz++);
generated methods are a heuristic until BSI publishes `assessment.csv`; a plan copies objectives, so a
later change in the profile reaches only plans generated afterwards.

## Tests
TEST-AP-01 (objectives, action-word mapping, alters merge), TEST-AP-02 (generation, precedence,
filters, schema validity), TEST-AP-03 (bootstrap profiles, re-run), TEST-AP-04 (assistant incl. gate
G9, list run filter and zip, editor), TEST-AP-05 (E2E), TEST-SCHEMA-01/02 (schema vendoring, golden
fixtures).
