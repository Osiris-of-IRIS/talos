# ADR-0090: Browser Notifications — a New Release and Overdue POA&M Items

- **Status:** Approved
- **Date:** 2026-12-23
- **Deciders:** Product owner (what is told, once, opt-in, only while TALOS is open), engineering (marked)
- **Amends:** ADR-0004 (a row for what was told), ADR-0041 (section `notifications`)
- **Decision IDs:** ADR-0090 (references ADR-0002, ADR-0004, ADR-0041, ADR-0059, ADR-0074)

## Decision

1. **Two switches in the settings, both off (PO).** The browser asks for permission when one is switched on, never before. An example
   notification follows, which also finds out where a page cannot notify *(engineering)*: on Android it needs a service worker,
   which TALOS does not have.
2. **A new release.** The build writes its version into `version.json`; an open tab compares it with its own. The page then also
   shows a notice with a button to reload.
3. **Overdue:** items of a POA&M that are not closed after their deadline **(PO)**. Tasks of an assessment plan have no "done", so
   they would be false alarms. All new ones share one notification.
4. **Once (PO).** What was told is remembered in this browser, with the deadline: when a new deadline passes, that is news again. It
   is claimed in one transaction, so of two open tabs only one tells it *(engineering)*. It is no setting and not in the settings file.
5. **Only while TALOS is open (PO):** at the start, when the tab comes to the front, and every hour. Push needs a server.
6. **A notification says how many, not what** *(engineering)*. The title of an item names a weakness, and notifications show on locked
   and shared screens.

## Consequences

**Positive:** no server, no service worker, no data leaves the browser; `version.json` comes from TALOS's own origin.
**Negative:** who does not open TALOS is not told. Clearing the browser's data tells everything once more.

## Observability
`Release check failed`, `Notification could not be shown` (with the topic), `Looking for news failed`.

## Tests
TEST-NOTIFY-01, TEST-NOTIFY-E2E-01, TEST-USET-01 (settings).
