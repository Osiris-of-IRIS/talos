# ADR-0060: Dashboard Assessment State — Latest Finding per Control, Current for N Months

- **Status:** Approved — amended by ADR-0076 (a share of 100 % means all controls, 0 % none) and ADR-0079 ("not applicable" left out unless it currently fails), §3 added 2026-12-24; ADR-0101 (accepted risks are neither open nor overdue); amended by ADR-0115 (own tab, bars)
- **Date:** 2026-12-21
- **Deciders:** Product owner (2026-12-20, ticket #11 Q5: "make the assessment deadline configurable in
  settings (including their import/export) and use your default [12 months]; any number of months, a
  dropdown with 1, 3, 6 or 12"), engineering (mechanics, marked)
- **Decided by:** product owner (§1 rule, §2 setting), engineering (everything marked)
- **Amends:** ADR-0034 (the third dashboard tile), ADR-0041 (a new settings section)
- **Decision IDs:** ADR-0060 (references ADR-0055, ADR-0058, ADR-0059)

## Decision

### 1. One bucket per still-required control (PO; mechanics engineering)
Per SSP, each control that is still a requirement (ADR-0055) counts by its **latest finding** across
every results document of that SSP (results → plan → SSP):
- **satisfied** / **not satisfied** — that finding is at most N months old;
- **outdated** — it is older;
- **never assessed** — the control has none.
*(engineering)* A finding's date is its observation's `collected`, else its result's `start`; on equal
dates the later document wins. "N months back" is calendar months, the day clamped to the month's end
(31 March − 1 month = 28/29 February). Results whose plan or SSP is not in the workspace are not
counted. The tile shows the totals as a bar chart and, per SSP, the four counts, the share assessed
(current), the date last assessed and the SSP's open and overdue POA&M items (ADR-0059).

### 2. The setting (PO)
`assessment.currentForMonths` in the user settings (ADR-0041): any whole number from 1 to 120, default
12. The Settings page offers 1, 3, 6, 12 and "other …" (a number field); an invalid number is shown
and not saved. It is part of the settings file (download/upload). *(engineering)* A new section with a
default: files without it load with 12, so the settings version stays 1; a value out of range is the
new problem code `range`.

### 3. Which finding is the latest (added 2026-12-24, v0.55.0, PO)

Findings only have a day, so audits of one day are ordinary. "The later document" is the one made later; TALOS had taken the order of
random ids. A date in the future is not saved, and tools get an error for it and for days that do not exist. *(engineering)* No finding is newer
than its document: a later date in a stored one counts as the day it was last saved, with one day of tolerance for time zones.
Results of a tool for one control in one call become one proposal: a failure stays a failure, all evidence is kept, failures first.
TEST-DATE-01, TEST-POAM-04, TEST-DASH-03, TEST-AR-02, TEST-AUTO-02.

## Consequences

**Positive:** one look shows what is assessed, failing, stale or never looked at, per system; the
window follows each user's audit cycle.
**Negative:** the window is per browser (a setting, not stored in the artifacts), so two users may see
different "outdated" counts for the same workspace.

## Tests
TEST-DASH-03 (buckets, latest finding, window, month-end rule, POA&M counts), TEST-DASH-04 (dashboard
tile incl. the configured window), TEST-USET-01 (the setting, its validation and the file), TEST-SETTINGS-02 (the field), TEST-POAM-03 (E2E ends
on the tile).
