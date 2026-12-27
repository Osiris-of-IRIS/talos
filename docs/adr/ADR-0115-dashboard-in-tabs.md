# ADR-0115: The Management Dashboard in Tabs, with the Risks

- **Status:** Approved
- **Date:** 2026-12-27
- **Deciders:** Product owner (plan of I7 with a mock-up, Q1–Q5 "as recommended"), engineering (marked)
- **Amends:** ADR-0034 (page, charts), ADR-0035 (place of the threats), ADR-0060, ADR-0073 §4, ADR-0076 (ring beside others), ADR-0063 (example), ADR-0114 (filters of the register)
- **Decision IDs:** ADR-0115 (references ADR-0010, ADR-0016, ADR-0047, ADR-0079)

## Context

The dashboard was one column of 3,100 px: a ring, a pie, two bar charts and a table with nine columns, each with its explanation in front. Results of the risk analysis were not in it, although the
management has to approve them.

## Decision

1. **Five tabs (PO):** Overview, Risks, Implementation, Assessments, Standards. The tab is in the address.
2. **Calm (PO):** a tab shows what matters, the rest is found. Explanations and what a number leaves out are behind a "?"; details show when one points at a mark or reaches it by keyboard; "As a table" has every number, as a finger cannot point.
   Systems that need attention come first, from the ninth on behind a button. *(engineering)* With up to eight systems each tab fits a window of 1280 × 800 without scrolling; a test holds it. Missing controls stay visible, as they change the figures (ADR-0098).
3. **Risks (PO):** the matrix today or after the measures, four figures, the four highest risks. The overview names what waits for the management. *(engineering)* Each figure leads to the register with the same filter (`src/data/riskOverview.ts`),
   so both show the same. Levels are shades of one hue; red is only for what needs action. An exception the management approved is counted, but is no alarm. A MUSS is not among the risks (ADR-0103).
4. **Bars instead of pie and columns (PO).** "Threats addressed" stands with the implementation, as it says nothing about likelihood or impact. *(engineering)* They are plain elements, so **Recharts is removed**; BSI's threats are only loaded when somebody opens that view.
5. **The example has a method and six risks (PO)**, one in each stage, all made up. Two processes have none, so that TALOS has something to name.

Not included: figures over time, as TALOS keeps no history of them; a report to print (D1).

## Consequences

**Positive:** the script of the dashboard is 30 KB instead of 460 KB. **Negative:** one click more to a table; old links to the open list of threats (`?open=threats`) lead to the overview.

## Tests
TEST-DASH-12 (figures, filters, what waits), TEST-DASH-13 (tabs), TEST-DASH-14 (E2E: no scrolling, matrix to register, phone), TEST-DASH-04, 06, 07, 10, 11, TEST-MAPUSE-05, TEST-EXDOC-01.
Mutation check (2026-12-27): 15 mutations; four survived and got tests.
