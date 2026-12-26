# ADR-0078: SSP Page — the State First

- **Status:** Approved — amended by ADR-0079, ADR-0097 §10a (filter by BSI's attributes beside the status)
  — amended by ADR-0106 (actions beside the title)
- **Date:** 2026-12-22
- **Deciders:** Product owner (ticket "Beautification 3", answers Q1–Q7), engineering (marked)
- **Amends:** ADR-0011 (status symbols), ADR-0046 §5 (identity line), ADR-0047 §1/§4 (header, Metadata tab), ADR-0063 §4 (missing
  catalogs also on the SSP page)
- **Decision IDs:** ADR-0078 (references ADR-0010, ADR-0034, ADR-0044, ADR-0055, ADR-0060, ADR-0076, ADR-0077)

## Context

An SSP opened with UUIDs and version numbers. How far the system is, was not said anywhere on its page; the implementation status of
a control was small grey text. Without the BSI catalog the controls were bare ids, with no hint why.

## Decision

1. **Header of all eight document types (PO):** title, then one short line with version, last change and, for documents of
   others, the origin. UUID, OSCAL version, document-ids and origin are in the Metadata tab. It stays the first tab (ADR-0047).
2. **State panel of an SSP (PO):** a small ring, the four figures of the dashboard and key facts (baseline profile, last
   assessed, groups). The ring shows what the SSP's segment shows on the dashboard and fills once; no light circles it.
   "Implemented" leads to the controls; "assessed", "open" and "overdue" lead to the document if there is exactly one, else to the list.
   *(engineering)* Everything comes from `useDashboardData`, so page, list and dashboard cannot disagree. Until it is loaded
   the figures are "…", never 0, and header and tabs do not wait.
3. **Status label:** symbol, word and colour, never colour alone; the colours are those of Control Coverage (ADR-0034).
   ✓ implemented · ½ partial · ⇄ alternative · ○ planned · – not applicable · ? unspecified. *(engineering)* A status that is not one
   of OSCAL's five is shown as it is written. In the editor the label is on the row of a control (PO), for the control as a whole.
4. **Filter by status (PO)** above the controls, with counts, in the address (`?status=`). *(engineering)* A control counts by
   its least complete status (ADR-0034); controls that are no longer required have their own entry, so the counts add up.
5. **Missing catalog (PO):** the page offers the BSI catalogs that its own baseline needs, not those of other profiles.
6. **One home for the status** *(engineering)*: `src/models/implementationStatus.ts` reads, writes and reduces it. Before,
   dashboard and SSP pages imported it from each other.

## Consequences

**Positive:** the first look at an SSP says how it stands and what to do next. **Negative:** the page loads all SSPs, results and
POA&Ms for its figures. The document-id takes one more click where another tab is open.

## Tests
TEST-SSPSTATE-01 (look of the status), TEST-SSPSTATE-02 (panel, header, filter, editor, missing catalog), TEST-SSPSTATE-03 (E2E).
