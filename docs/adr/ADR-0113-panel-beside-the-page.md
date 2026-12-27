# ADR-0113: A Panel Beside the Page

- **Status:** Approved — amended by ADR-0116 (a second view, "Ask")
- **Date:** 2026-12-26
- **Deciders:** Product owner (feedback of users, F3; drawn design, answers Q1–Q2 "as recommended"), engineering (marked)
- **Amends:** ADR-0029 (app shell), ADR-0041 (setting `views.sidePanel`), ADR-0106 §3 (width)
- **Decision IDs:** ADR-0113 (references ADR-0067, ADR-0074, ADR-0081, ADR-0103)

## Context

On a screen of 1920 px, 376 px beside a document and 696 px beside a list were empty. To follow an audit one had to go through the lists.

## Decision

### 1. Where
Documents (read page and editor) and lists have a panel, "Alongside". The starchart and the architecture have none, as they use the whole width; forms, assistants, settings and FAQ
have none either. *(engineering, differs from the plan)* **The homepage has none:** it already shows the last documents and the assistants.

### 2. What
- **Document:** what to do next, what belongs to it, its assistant. The next steps come from its plans of action: overdue, to classify or analyse, waiting for the management, open; or
  an assessment that is missing. What belongs to it: what it builds on, through all levels, and what builds on it. For an SSP and the documents of an assessment that is every
  assessment of the SSP, for a profile or catalog only what uses it directly. Three of a kind, then "n more".
- **List:** what was edited last, and all assistants.
- The assistants stay in the navigation as well (PO): on a small screen the panel is closed, and they would be hard to find.

### 3. How
- From 1900 px it stands beside the page, open until the user closes it; that is kept as a setting (PO). Pages keep their width. *(engineering)* 1900 px are the sidebar, the widest
  page and the panel.
- On smaller screens a button at the top right opens it over the page. It closes with Escape, with a click beside it, and on the way to another page.
- *(engineering)* Its content is loaded when it opens (ADR-0074). It follows changes of the workspace once nothing was written for 0.4 s.

## Consequences

**Positive:** from the results to the plan, the SSP and its actions in one click. A chat (I1) can become a second tab there. **Negative:** the panel reads all documents of the workspace;
they are shared with the lists and the homepage.

## Tests
TEST-PANEL-01/02, TEST-PANEL-E2E-01, TEST-USET-01. Mutation check: see ADR-0112.
