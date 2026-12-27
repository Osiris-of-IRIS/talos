# ADR-0063: Example SSPs and Assessments, and a Portable Component Source

- **Status:** Approved — amended by ADR-0081 (§4: the example fetches BSI's documents); amended by ADR-0115 (method and risks in the example)
  — amended by ADR-0107 (more roles in the example)
  — amended 2026-12-26 (titles of plans and results)
  — amended by ADR-0087 (the example brings SSP groups)
- **Date:** 2026-12-21
- **Deciders:** Product owner (todo "example data for component-definition, SSP and Assessments";
  plan and Q1–Q5 approved as recommended, 2026-12-21), engineering (mechanics, marked)
- **Decided by:** product owner (§2, §3 contents, §4 rules), engineering (everything marked)
- **Amends:** ADR-0023 §2 (how an SSP component names its source), ADR-0037 (what "the same shared
  component" is), ADR-0042 (the example also holds documents), ADR-0057 §6 (component-definition filter)
- **Amended by:** ADR-0078 §5 (missing catalogs are also offered on the page of an SSP)
- **Decision IDs:** ADR-0063 (references ADR-0040, ADR-0053, ADR-0054, ADR-0060)

> **Amended by ADR-0072 (2026-12-22)**, §3: the example documents use autosemver.

> **Amended 2026-12-26 (PO, F6)**, §3: plans and results are called "Prüfplan — <system>" and "Ergebnisse — <system>". The name of the audit is only their tag.

## Context

The example environment had assets only: no SSP, no assessment, an empty dashboard. One example SSP must
use BSI's Passwortrichtlinie, which stays in the BSI library until the user imports it. But an SSP
component named its component-definition only by the *workspace record uuid* (ADR-0023), and adopting a
library file creates a new one, so such an SSP could never find its source, neither after the import nor
after an export into another workspace.

## Decision

### 1. An imported component links to its component-definition *(engineering)*
It carries OSCAL's own link `rel="imported-from"` ("the component-definition that originally defined the
component") to a back-matter resource with the definition's document-ids and, for BSI content, the
library file; `resource-fragment` names the component. One resource per component-definition. The
provenance props stay. `src/data/componentSource.ts` is the only place that finds the source: the exact
record of the provenance, else the link, else (older SSPs, which have no link) the provenance uuid, both
through the shared resolver (ADR-0054). Staleness, refresh, prefill, "Apply to…" and the assessment-plan
filter all use it.

### 2. Open component-definitions are shown and imported in one click (PO)
The SSP's System implementation tab (read page and editor) lists the component-definitions its components
come from. One the workspace lacks but the BSI library has is an open reference with **Import from the
BSI library**; afterwards it resolves by document-id, so the SSP is not changed. Anything else offers
"Resolve…" (ADR-0054 §2). *(engineering)* An open reference is no compliance finding: the SSP holds its
own copy of the component. A choice between stored versions is remembered in the provenance, because
versions of one document share their document-ids.

### 3. Six SSPs, three of them assessed (PO)
ISMS, Domänen-Controller (S001), Finanzbuchhaltung (A008), Internes Netz (N901), Mitarbeitende (U001, uses
the Passwortrichtlinie) and Serverraum Bad Godesberg (R002, engineering's pick), in German. Each has a
profile of 14–18 selected Grundschutz++ controls (98 in total, PO Q1: a hand-written selection, not the
full 37–368). S001, A008 and U001 have a plan, results and a POA&M. A failed finding always belongs to a
control that is partial or planned, a passed one to one that is implemented or alternative (PO Q5), so
the three dashboard tiles tell one story; their calculations are unchanged.
*(engineering)* `tools/community-institute-example/content.ts` holds the texts; `tools/gen-community-institute-example.mjs`
builds `src/data/examples/community-institute-documents.json` with the app's own generators, offline and
deterministic. The SSPs carry the bootstrap's correlation keys, so a later run updates them (ADR-0053).
Plans quote BSI's control texts; the documents name the source and its license (CC-BY-SA-4.0).

### 4. Loading (PO Q2–Q4)
"Load example environment" loads the documents too, still without network. **Merge** adds missing
documents and leaves stored ones alone; **Replace** resets the example's own documents and never touches
the user's. All dates move by the days since the content's reference date, so the last audits are always
2–5 weeks old and the ones before more than a year. The Grundschutz++ catalog (6 MB) is not shipped: the
Assets page offers a one-click import of every BSI catalog that workspace profiles use and the workspace
lacks. *(engineering)* Identity is the document's fixed uuid; all documents are written in one
transaction; the load's log record counts `documents: {added, kept, reset}`.

## Consequences

**Positive:** one click gives a full, valid example of every layer; component sources survive export,
re-import and re-adoption.
**Negative:** the example adds a lazy 47 KB (gzip) chunk; without the catalog, controls show as ids and
risks as unmapped. If BSI removes a used control, it shows as "no longer a requirement" (ADR-0055) until
the content is changed. A document deleted by the user comes back with the next load. Existing SSPs get
the link only for newly imported components or after "Resolve…".

## Tests
TEST-CDSRC-01 (source resolution, binding), TEST-CDSRC-02 (open references on read page and editor),
TEST-SGRP-02 (one component named by different uuids), TEST-EXDOC-01 (contents: validity, references,
dashboard numbers, no drift from the generator), TEST-EXDOC-02 (dates, merge, replace, bootstrap re-run),
TEST-EXDOC-03 (E2E), TEST-ASSET-07 (button, catalog offer). Mutation check (2026-12-21): seven mutations of
source resolution, "Apply to…" matching, merge, date shift and catalog offer; all fail a test (one only
after a test was added).
