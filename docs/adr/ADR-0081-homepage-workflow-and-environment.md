# ADR-0081: The Homepage — the Workflow, the State, and an Environment That Loads as a Whole

- **Status:** Approved — amended by ADR-0082, ADR-0083 (icons of the features), ADR-0084 (OSCAL explained beyond the homepage)
  — amended 2026-12-26 (order of step 2)
  — amended by ADR-0106 (tabs of the Assets page)
  — amended by ADR-0100 (people in the environment file)
  — amended by ADR-0091 (architecture in the overview)
  — amended by ADR-0110 (processes in the environment file and the navigation)
- **Date:** 2026-12-23
- **Deciders:** Product owner (ticket "Beautification 5", part of #14, answers Q1–Q8 and the choice among three drawn options),
  engineering (marked)
- **Amends:** ADR-0006 (what the landing page shows), ADR-0029 (card grid, order of the sidebar, hero), ADR-0041 (section `views`,
  tabs), ADR-0063 §4 (the example fetches BSI's documents), ADR-0066 (what the expert option shows), ADR-0076 §4 (no light)
- **Decision IDs:** ADR-0081 (references ADR-0004, ADR-0005, ADR-0026, ADR-0042, ADR-0043, ADR-0062, ADR-0074, ADR-0080)

## Context

The landing page was a large image and 15 equal cards, whatever the workspace held. It serves two kinds of users: those who want to
look around, and those who set up the management of their organization.

## Decision

### 1. The workflow is the structure (PO)
Three steps, after OSCAL's layers: **choose what applies** (control), **describe your systems** (implementation), **check and
fix** (assessment). Every feature is in the step it belongs to; "Data" and "Assistants" are no groups any more. The assistants are
the actions of a step, named after what one gets: "Pick and tailor controls for a system or solution", "Make a solution
template", "Set up many systems". The sidebar has the same order, the dashboard first. *(engineering)* Both read
`src/app/navigation.ts`; the sidebar keeps the short names of the pages.

**Order of step 2** (PO, 2026-12-26, F2): assets, business processes, SSPs, SSP groups, component-definitions; then the assistants, SSPs before
templates. Everything there builds on the assets.

### 2. Three views (PO)
- **Start** (nothing in the workspace): two doors, *look around* and *set up your organization*, below them the workflow.
- **Path:** the workflow in full; until the first SSP with three first steps that are ticked when done.
- **State:** the ring of the dashboard with its four figures, below it the workflow in short.

The setting `views.homepage` chooses: `auto` (default: path until there is an SSP, then state), `path` or `state`. Without an SSP
there is no state to show, so it is the path. A third idea, the workflow as a circle, was dropped: it shows one step at a time
and looks like the ring.

### 3. Next step and last documents
One **next step**, the first that applies: overdue measures, failed controls without a plan of action, no catalog or profile, no
plan, no results, open measures, controls not implemented, controls not currently assessed. *(engineering: the order)*
**Continue where you left off** (PO) lists the five last changed documents and leads to their read pages. Edited documents come
before ones that were only loaded; if none was edited, the heading says "recently added".

### 4. Settings: tab "Views" (PO)
It holds the homepage and the OSCAL option. That option now stands for background information in general: on the homepage it adds
the OSCAL layers and what each feature is for. Without it, TALOS shows what the workflow needs.

### 5. An environment names its library documents (PO)
The example has a file `library-documents.json` with the document-ids of Grundschutz++, the Passwortrichtlinie and both mappings.
They are fetched from the BSI library when it is loaded (about 8 MB). *(engineering)*
- An entry is **type and document-id**: BSI's catalog Grundschutz++ and its profile share one id. Documents without an id are
  named by their path.
- Always the version the library has now. A document the workspace has, in any version, is neither fetched nor changed.
- Assets and documents are stored first and need no network. The library documents follow with a progress display, also when
  the user goes to another page. What failed is named and can be tried again.
- Then the homepage leads to the dashboard and to the starchart with the mappings selected.

### 6. The environment as a zip (PO)
The Assets page saves everything as one zip: `asset-workspace.json`, `ssp-groups.json`, `documents/*.json` (as in any export) and
`library-documents.json`, which only names the library documents nobody edited. *(engineering)* It can be loaded again: that adds
what is missing and never changes what is there. Files that unpack to more than 500 MB are refused. User settings are not in it,
they have their own file and contain a name and an address. Controls dropped by updates (ADR-0055 §4) are not in it either.

### 7. Look *(engineering)*
The whole statue is visible on the start page. Later a slim bronze band with a Greek key replaces the image, so a returning user does
not load it. The ring fills once; the circling light stays on the dashboard.

## Consequences

**Positive:** the page says what to do next, and one click shows a complete example. An environment can be backed up and passed on.
**Negative:** the example is complete only with a network. A restored library document can be newer than the saved one. The page
reads all documents for the state; this happens after it is shown.

## Tests
TEST-LAND-01…04 (views, workflow, gating, state), TEST-HOME-01 (rules), TEST-HOME-02 (E2E), TEST-ENV-01 (library documents),
TEST-ENV-02 (zip), TEST-ENV-03 (Assets page), TEST-SETTINGS-03 (tab), TEST-USET-01, TEST-SIDEBAR-01. Mutation check: nine, all caught.
