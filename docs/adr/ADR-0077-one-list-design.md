# ADR-0077: One Design for All Document Lists

- **Status:** Approved — amended by ADR-0079
- **Date:** 2026-12-22
- **Deciders:** Product owner (ticket "Beautification 2", answers Q1–Q6), engineering (marked)
- **Amends:** ADR-0027 §5 (deleting one document asks first), ADR-0010 (every type has its colour in its list)
- **Decision IDs:** ADR-0077 (references ADR-0010, ADR-0027, ADR-0034, ADR-0040, ADR-0043, ADR-0046, ADR-0060, ADR-0076)

## Context

Eight list pages were near copies of each other. A row said little about its document or wrapped badly, the bin stood behind
a title of any length, and one click on it deleted the document for good.

## Decision

1. **Which lists (PO):** the eight of OSCAL documents. Assets stay a table, the library keeps its layout.
2. **A row** has a checkbox, the title, what is worth knowing, a progress bar, the date of the last change and a "⋯" menu,
   always in the same place. Where there is little room it takes several lines.
3. **Progress (PO):** SSPs: implemented controls; results: assessed controls; POA&Ms: closed items. Other types have none.
   *(engineering)* An SSP's bar, open and overdue items come from the calculation of the dashboard's ring (ADR-0076), so the
   two cannot disagree; the bar appears once all of it is loaded.
4. **Status (PO):** what needs attention or tells documents apart: open and overdue items, failed controls, not compliant, a
   newer published version, another version of the same document, language, audit run. The origin is named for imported
   documents and those of the BSI library only.
5. **Last change (PO):** the document's own `last-modified`, which travels with the file. *(engineering)* Without a valid
   date the place stays empty.
6. **Menu (PO):** Download and Delete; for catalogs also the external viewer. Deleting asks first. *(engineering)* Afterwards
   the focus is on the next row's menu, or on the heading when the list is empty.
7. **One page** *(engineering)*: `<ArtifactListPage>` has upload, selection, bulk actions, messages and rows; a list page only
   says what is special to it. Bulk actions take the selected rows that are shown: a run filter protects what it hides.

## Consequences

**Positive:** eight lists that look and work the same; a change is made once.
**Negative:** deleting takes three clicks instead of one; for several documents the bulk action is faster. The SSP list
loads assessments and POA&Ms too.

## Tests
TEST-LIST-01 (all eight lists: row, menu, deleting, selection), TEST-LIST-02 (progress, status and date per type),
TEST-LIST-03 (E2E: 360 px, both themes, same numbers as the ring).
