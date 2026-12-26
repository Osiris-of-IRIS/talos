# ADR-0096: Leaving a Page — Unsaved Input and the Keyboard Focus

- **Status:** Approved
- **Date:** 2026-12-24
- **Deciders:** Product owner (editors too, the router, focus on the heading of new pages), engineering (marked)
- **Amends:** ADR-0002, ADR-0049 (router), ADR-0076 §6 (back from the page of an SSP)
- **Decision IDs:** ADR-0096 (references ADR-0004, ADR-0074, ADR-0082, ADR-0090)

## Context

Editors and assistants lost what was typed without a word when one followed a link or went back. And a new page took the keyboard focus away:
who uses a keyboard or screen reader started again at the top of the page, also on the way back.

## Decision

### 1. TALOS asks before input is lost (PO: editors and assistants)
On links, "back" and "forward" in a dialog of its own; on closing or reloading the tab the browser asks in its own words. Nothing is asked
after saving, or when the input is as before.
- *(engineering)* Pages report their value with `useUnsavedChanges(value)`. Until the user touches the page, changes are the page's own
  (loading, default creator). The comparison runs only when somebody leaves, as documents can be large.
- *(engineering)* Also the creator in the settings and the relations of an asset. In the bootstrap only typed text counts: the choices are
  two or three clicks. A half-filled row that was not added yet does not count.

### 2. A data router (PO)
`createHashRouter` instead of `<HashRouter>`: only it can stop a navigation. Addresses and `<Routes>` stay. It costs 17 KB in the shell.
- *(engineering)* One route holds the whole app, and errors are passed on, so that no error page of the router appears.
- *(engineering)* Pages opened from outside the router (notifications) go through `openPage`, so that they ask as well.
- **Not covered:** an address typed by hand while the app is open; the router learns of it too late.

### 3. The focus between pages (PO)
A new page starts at its heading. "Back" and "forward" return to the link or button one left from, or to the heading if it is gone.
- *(engineering)* Only for the keyboard and screen readers: after a click with the mouse nothing moves, as in ADR-0076 §6.
- *(engineering)* Pages load their data later, so TALOS waits: until the page is quiet for 0.4 s, at most 5 s, and no longer than until the
  user does something. Within a page (tabs, groups of the ring) the page itself takes care.

**Added 2026-12-26 (v0.63.0, bug):** on a slow computer the bootstrap assistant asked after a run, although the run had saved everything.

## Consequences

**Positive:** no silent loss; the keyboard goes on where it was.
**Negative:** 17 KB more; a new editor has to report its value.

## Tests
TEST-LEAVE-01 (what is unsaved), TEST-LEAVE-02 (dialog), TEST-FOCUS-01 (focus), TEST-LEAVE-E2E-01 (browser).
