# ADR-0076: The Guardian's Watch — a Ring of All SSPs on Top of the Dashboard

- **Status:** Approved — amended by ADR-0096 (focus between pages), ADR-0081 (the ring on the homepage, without the light); amended by ADR-0115 (ring in a card of the overview)
- **Date:** 2026-12-22
- **Deciders:** Product owner (ticket "Beautification 1", answers Q1–Q6), engineering (marked)
- **Amends:** ADR-0034 (page layout), ADR-0060 (rounding of the share assessed)
- **Decision IDs:** ADR-0076 (references ADR-0010, ADR-0020, ADR-0035, ADR-0037, ADR-0055, ADR-0060, ADR-0074, ADR-0075)

## Context

The dashboard was a column of separate charts. To learn how things stand, one had to scroll and combine them.

## Decision

### 1. What it shows (PO)
The astrolabe ring of the starchart, one segment per SSP, all of the same size, by name. The charts stay below as detail.
- **Implemented:** controls with that status, solid. "Partial" and "alternative" are hatched. "Not applicable" and controls
  that are no longer required (ADR-0055) are left out. Risk Coverage counts "alternative" as covered (ADR-0035); here it is not.
- **Marks on the rim** are the open POA&M items, a dot each; an overdue one is a diamond. From six on, one mark of each kind
  carries the number. A hollow mark: controls failed their latest assessment, but the SSP has no POA&M.
- **Four figures** beside it, for the SSPs the ring shows: implemented, assessed (controls with a current finding, satisfied
  or not, ADR-0060), open, overdue.
- *(engineering)* A share is rounded, but 100 % means all and 0 % none; the Assessment State table does the same.

### 2. More than 24 SSPs (PO)
Up to 24 SSPs have their own segment (15° each). With more, a segment is a top-level SSP group with all its subgroups; a
click opens it. An SSP in several groups is in each of their segments, but the figures count it once. SSPs without a group
share a segment. If there are still more than 24, the 23 with the most overdue, then open items stay and the rest is one
segment "others". *(engineering)* The open group is in the address (`?group=`), so "back" works. Where only one segment
would remain, its content is shown instead.

### 3. How it is drawn *(engineering)*
- **SVG**, not the canvas of the starchart: with at most 24 segments every one can be a real link with a spoken name, and
  the colours are the CSS tokens. No chart library, so other pages can use `src/shared/ring/` without loading Recharts.
- **Names** stand in two columns beside the ring. Where there is little room they are a list below it.
  A long name is shortened in the middle (PO, 2026-12-23), as names that start alike differ at the end. Names that would then
  look the same keep the part that differs (PO, 2026-12-24): "Webserv…Nord…zentrum". The whole name is said, and shown as
  tooltip. The starchart keeps shortening at the end: its long names are sentences.

### 4. Movement (PO: fills once, then one light circles it)
*(engineering)* The light makes three rounds, as Talos did around Crete, and rests: movement that never ends would need a
switch to stop it (WCAG 2.2.2). With `prefers-reduced-motion` nothing moves.

### 5. PNG export
As in the starchart (ADR-0075 §6): 3,840 px wide, transparent in the colours of the theme or on black in the night colours;
always with names and figures.

### 6. Focus after opening a group (PO, 2026-12-23)
The ring is replaced, and the focus went to the top of the page. Opened by keyboard, the focus now goes to the first segment; on the
way back to the group one came from, or the one around it. *(engineering)* Only by keyboard: a segment in focus shows its own
figure in the middle, and after a click with the mouse that should stay the figure of all. "Back" and "forward" of the browser
(PO, 2026-12-24) do the same, if the focus was in the part that went with the old ring. Coming back from the page of an SSP:
ADR-0096.

## Consequences

**Positive:** one look answers how things stand and where to look first; each segment leads there.
**Negative:** all segments have the same size, so the filled part of the ring is not the overall share; the figure is.
With groups, segments overlap: they do not add up to the figures.

## Tests
TEST-DASH-08 (segments, groups, figures, speed), TEST-DASH-09 (geometry), TEST-SHORTEN-01 (names), TEST-DASH-10 (ring and figures on the page, focus),
TEST-DASH-11 (E2E: both themes, narrow window, export, reduced motion).
