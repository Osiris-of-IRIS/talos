# ADR-0101: Actions Follow the Audits, and Risks Are Accepted for a Time

- **Status:** Approved — amended by ADR-0103 (§5: the risk of a SOLLTE goes to the management, after a risk analysis), ADR-0114 (risks of the register are items too)
- **Date:** 2026-12-25
- **Deciders:** Product owner (package B of the framework review, 2026-12-24; answers to Q1–Q5, "all as recommended"), engineering (marked)
- **Amends:** ADR-0059 (§1 one POA&M per SSP, §3 status), ADR-0060 (open and overdue items), ADR-0092 (`propose_poam`)
- **Decision IDs:** ADR-0101 (references ADR-0040, ADR-0055, ADR-0098, ADR-0099)

## Context

Every results document got a POA&M of its own: a control that failed twice was two items, and a passed audit closed none. All three frameworks
ask to follow a finding until its effect is checked (BSI VRB.6.1, NIST CA-5, ISO 27001 10.2). Accepting a risk was a status without a name or an end.

## Decision

1. **One POA&M per SSP (PO).** New actions go into the newest one. Older ones stay and are kept up to date; duplicates are shown, not merged.
   Results lead to "Update actions" of the system once it has a POA&M; a proposal of a program changes that POA&M too.
2. **TALOS proposes, the user selects (PO).** `#/ssps/<uuid>/actions` shows what the latest finding of each control asks for: close, open again, add.
   The list of POA&Ms names the systems where something waits. *(engineering)* A finding counts only when it is news: not what the item holds
   already, and not older than the last audit or decision of the item. On the same day the audit counts. Opening again takes the old due date away.
   Results that are not OSCAL-compliant change nothing and are named (gate G11).
3. **Known gaps need no audit (PO).** Controls that are planned, partial or missing are selected at first; those without a status are only offered,
   and *(engineering)* those whose action was closed before. Additional controls (ADR-0098 §2) are left out.
4. **Closing by hand needs proof (PO):** a text or a link. A passed audit is proof by itself.
5. **A risk is accepted by a person, with a reason, until a day (PO);** twelve months are suggested. Meanwhile the action is neither open nor overdue; then it is
   both. All other figures still count the control as not met. **Never for a MUSS** (BSI 300-1, 4.1.2), and not while the control cannot be looked up, as
   nobody can tell then. *(engineering)* An item from elsewhere that names no control can be accepted, with a warning.
6. **In OSCAL** *(engineering)*: `deviation-approved` or `closed` as the status of the risk and an entry in its `risk-log` with `status-change`, `start`, and for an
   acceptance `end` and `logged-by` (role `risk-owner`); proof as description and a link `rel=evidence`. `deviation-approved` without an end, from
   other tools or from before v0.57.0, counts as open.

## Consequences

**Positive:** one place per system says what is left to do, and its history stands in the document. **Negative:** the workspace has to hold the audits; a POA&M
that names no SSP is not kept up to date. The texts in the log are English, like the others TALOS writes (open ticket).

A bug went with it: an uploaded item whose risk is not in the document got a new risk with every edit.

## Tests
TEST-ACT-01 (decisions, state), TEST-ACT-02 (what to change, gaps), TEST-ACT-03 (pages), TEST-AUTO-02/05 (programs), TEST-ACT-E2E-01.
Mutation check (2026-12-25): 13 mutations; two survived and got a test.
