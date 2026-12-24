# ADR-0079: One Count of Applicable Controls, Lists of One SSP, Tables That Fit a Phone

- **Status:** Approved
- **Date:** 2026-12-22
- **Deciders:** Product owner (follow-ups of ADR-0078, accepted), engineering (marked)
- **Amends:** ADR-0060 §1 (what is counted), ADR-0077 (a filter by SSP), ADR-0078 §2 (where figures lead)
- **Decision IDs:** ADR-0079 (references ADR-0055, ADR-0058, ADR-0059, ADR-0076)

## Context

The page of an SSP showed "12 of 17 controls" implemented beside "12 of 18" assessed, because only the first left out "not
applicable". A figure from several documents led to the list of all SSPs. The tables of plans, results and POA&Ms were up to
560 px wider than a phone, and the editor of POA&Ms too wide even for a 1280 px window.

## Decision

1. **One count (PO).** "Not applicable" is left out of the assessment state too. *(engineering)* Exception: a control called not
   applicable that **currently fails** its assessment is counted: the audit doubts the claim, and that must not disappear.
   An audit of a left-out control still counts for the date last assessed.
2. **Lists of one SSP (PO).** The lists of results and POA&Ms take `?ssp=<uuid>`, say so, and offer "Show all". *(engineering)*
   Bulk actions and "Create POA&Ms for this run" keep to what is shown; the zip of a run stays the whole run. Until the SSP is
   loaded the list is empty, not full. An unknown SSP shows everything. `src/data/assessedSsp.ts` decides which SSP a
   document is about, for dashboard, pages and lists.
3. **Tables (PO).** `<StackableTable>`: where there is little room, a row is a block and each cell names its column.
   *(engineering)* The table of plans uses it as well. Roles are explicit, as browsers drop them once `display` changes. Fields take the width of their column.
4. **Assets (PO, 2026-12-23).** The list of assets uses it too, as `compact`: *(engineering)* four short columns fit any window but
   a phone, so it becomes blocks at 560 px instead of 900, with the checkbox beside the name. "Select all" is in the header, which
   the blocks do not show; there it stands above them with its name (`whenStacked`), and only one of the two can be reached.

5. **Dashboard (PO, 2026-12-24).** Its five tables use it as `compact="named"`: *(engineering)* blocks on a phone as in 4, but the first
   cell says what the row is about, so it is the title of the block.

## Consequences

**Positive:** both shares are of the same controls, but for the exception. **Negative:** shares assessed rise a little compared
with earlier releases (example data: 36 → 37 %).

## Tests
TEST-DASH-03 (count), TEST-DASH-06 and TEST-MAPUSE-05 (dashboard, six widths, both languages), TEST-LIST-02 (filter), TEST-LIST-03 (phone and desktop, assets, E2E), TEST-TABLE-01 (roles, column names),
TEST-SSPSTATE-02/03 (links; importing the missing catalog, E2E).
