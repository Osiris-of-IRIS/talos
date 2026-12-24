# ADR-0094: Asking the Browser to Keep the Workspace

- **Status:** Approved
- **Date:** 2026-12-23
- **Deciders:** Product owner (that TALOS asks), engineering (when and how)
- **Amends:** ADR-0004 (the workspace is no longer only "best effort")
- **Decision IDs:** ADR-0094 (references ADR-0004, ADR-0081, ADR-0093)

## Context

The workspace is in IndexedDB, and there is no other copy. A browser short of space may delete the data of a site unless the site asked it
not to (`navigator.storage.persist()`). TALOS never asked.

## Decision *(engineering)*

1. **Quietly at the start**, where the browser decides without a question to the user (Chrome, Edge, Safari): only when there is something
   to keep, and at each start until it agrees, as it decides by how much a site is used.
2. **On a click in Firefox**, which shows the user a question. One that comes unasked is refused, and then stays refused.
3. **Shown beside the backup** on the page "Assets": whether the data is kept; if not, a button, and after a refusal what helps. Nothing is
   shown where the browser does not say.
4. **No promise beyond that:** it does not protect from clearing the browser data, private windows or a broken disk. The FAQ says so, and
   the backup stays the advice.

## Consequences

**Positive:** the most silent way to lose everything is closed where the browser agrees.
**Negative:** Firefox is recognized by its name, as no browser says whether it will ask. If that fails, a question appears at the start.

## Tests
TEST-PERSIST-01 (when TALOS asks), TEST-PERSIST-02 (what the user sees).
