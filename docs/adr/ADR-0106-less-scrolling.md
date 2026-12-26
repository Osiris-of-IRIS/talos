# ADR-0106: Less Scrolling — Actions at the Top, Lists One Can Search, Results in a Dialog

- **Status:** Approved
  — amended by ADR-0113 (panel on the right)
- **Date:** 2026-12-25
- **Deciders:** Product owner (feedback of users, items 1–5; answers to Q1–Q3, "as recommended"), engineering (marked)
- **Amends:** ADR-0022 (modal), ADR-0037 §2 (page of the groups), ADR-0042 and ADR-0081 §6 (Assets page), ADR-0047 §1 (header, save button), ADR-0053 (what a run says),
  ADR-0078 §1 (header), ADR-0092 (first tab)
- **Decision IDs:** ADR-0106 (references ADR-0011, ADR-0077, ADR-0079, ADR-0087, ADR-0096)

## Context

The result of a bootstrap run stood below four screens of form. The asset list came after all ways to import one. A title used 512 of 920 px, a page
960 of 1920 px, and the buttons of a document stood below both. Every SSP group was an open form.

## Decision

1. **Header of all eight document types (PO):** the title takes the free width, the actions of the whole document are at the top right: Edit, Download, the main
   action of the type, and "⋯" with the others. With little room the first ones are icons with a tooltip. *(engineering)* The room is that of the header, not of the window
   (container query). Compliance stands beside version and date. The menu closes before what it opens appears.
2. **Editors (PO):** "Save" stands there too and stays visible while one scrolls. The compliance panel stays at the end.
3. **Width (PO):** document pages and editors use up to 1280 px, all others stay at 960 px. Texts keep their line length.
4. **Assets page (PO):** tabs "Assets" and "Load and save". An empty workspace opens the second one. The list has a search and filters for type, protection need and
   responsible; 25 rows, then "Show more". *(engineering)* Search and filters are in the address. Bulk actions take what the filter shows, also the rows not yet drawn, and never
   what it hides (as ADR-0077 §7).
5. **SSP groups (PO):** a closed tree with the number of SSPs; a group opens to its groups and SSPs. Search, filter "without SSPs", open and close all; the form of a group
   appears on "Edit". *(engineering)* An SSP is a member of a category and of a type in it (ADR-0087): it is listed in the innermost one only and counted once. A hit of the search
   opens the way to it.
6. **Result of a bootstrap run (PO):** a dialog with result, warnings and categories without assets. *(engineering)* A button brings it back until the page is left.
7. **Automation (PO):** opens "Connect" until a companion was connected, unless a proposal waits. *(engineering)* Proposals also come from people and tools (ADR-0100). The choice is
   made when the page opens, so that connecting does not change the tab. Links to proposals name their tab.
8. **Modal** *(engineering)*: takes the focus, keeps it, and gives it back. **Notifications** appear at the bottom right: warnings stay until they are closed and would cover the actions.

## Consequences

**Positive:** what one looks for is on the first screen. **Negative:** the actions in "⋯" take one more click; a list does not show at a glance how long it is, so it says so.

## Tests
TEST-HEADER-01, TEST-ASSET-09/10, TEST-SGRP-01/04, TEST-BOOTSTRAP-14, TEST-AUTO-07, TEST-MODAL-01, TEST-LESSSCROLL-E2E-01.
Mutation check (2026-12-25): 13 mutations of ADR-0106 and ADR-0107, all caught.
