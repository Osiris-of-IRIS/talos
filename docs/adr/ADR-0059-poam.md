# ADR-0059: POA&M — One per Results Document, Items in Order of Work, Owner as Responsible Role

- **Status:** Approved
  — amended by ADR-0099 (§3: the owner has a role) and ADR-0101 (§1: one POA&M per SSP that follows the audits; §3: closing and accepting)
- **Date:** 2026-12-21
- **Deciders:** Product owner (2026-12-20 plan approval for #11c: "one item per failed finding, with
  owner, due date and status; sorted by effort and prerequisites"; Q4 "effort 0 first"), engineering
  (mechanics, marked)
- **Decided by:** product owner (§1 items, §2 order), engineering (everything marked)
- **Amends:** ADR-0040 §6 (consumption point G11) and the schema list (POA&M bundled: every OSCAL model
  is validated now)
- **Decision IDs:** ADR-0059 (references ADR-0044, ADR-0045, ADR-0057, ADR-0058)

## Context

An OSCAL POA&M holds `poam-items` (at least one), and may hold the `findings`, `observations` and
`risks` they relate to; a risk carries `status` (open … closed), a `deadline` and `remediations`
whose tasks name responsible roles. BSI controls carry an `effort_level` (0–5; 0 = "not rated,
always mandatory") and `links` with `rel=required` (prerequisite) or `rel=related`.

## Decision

### 1. One POA&M per results document, one item per not-satisfied control (PO)
"Create POA&M" on assessment results, or "Create POA&Ms for this run" on the results list (only for
results without one). Results are a gated input (**G11**). *(engineering)* The POA&M copies each
not-satisfied finding and its observation, adds one risk (status `open`, title and statement from the
finding) with a planned remediation and one task, and one item relating all three; the TALOS prop
`assessed-control` ties them to the control. It names the SSP (`import-ssp`, results → plan → SSP)
and links the results (back-matter resource, metadata link `rel=source`); it carries the run keyword.
Results with nothing not satisfied get no POA&M (OSCAL requires one item).

> **Amended 2026-12-22 (PO):** with several audits in one document, the latest finding per control counts
> (`latestFindings`, shared with the dashboard, ADR-0060): a failure a later audit passed is no item.
> *(engineering)* On the same instant the later audit counts; within one audit a failure is never hidden.

### 2. Order of work (PO)
A control that another item's control **requires** comes before it; otherwise by effort **0 first,
then 1–5, then none**; then the results' order. **Related** controls are only shown. *(engineering)*
Kahn's algorithm with that priority; a cycle (none exists in BSI's data today) is ordered by
priority alone and marked. The order is computed from the live catalog, so it follows catalog
updates; generation writes the items in that order too.

### 3. Owner, due date, status (PO; mapping engineering)
- **Status** = the risk's `status`; the table offers all six OSCAL values ("remediating" reads
  "in progress").
- **Due date** = the risk's `deadline` (end of that day, UTC).
- **Owner** = a person party in the metadata, named by the remediation task's responsible role
  `poam-item-owner`; a party no longer referred to is removed. The owner field commits when it is
  left (not per keystroke), and every table change is applied to the stored draft, not to the row the
  table last drew.

## Consequences

**Positive:** valid OSCAL at every step; items can be worked top-down; overdue items are countable for
the dashboard (#11d).
**Negative:** one remediation task per item (milestones, deviations and risk characterization are not
edited yet); a POA&M keeps its copy of the findings, so later result edits do not reach it.

## Tests
TEST-POAM-01 (creation, order, owner/due/status, patches, schema validity), TEST-POAM-02 (pages: create
from results, order on the page, gate G11, nothing open, run creation without duplicates, counts),
TEST-POAM-03 (E2E), TEST-POAM-04 (latest finding), TEST-SCHEMA-01/02 (schema vendoring, golden fixtures).
