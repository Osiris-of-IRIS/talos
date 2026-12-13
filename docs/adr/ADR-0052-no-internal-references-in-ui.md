# ADR-0052: No Decision Records or Other Internal References in User-Facing Text

- **Status:** Approved — implementation tracked in `todo.md` (medium priority, "Cull ADR mentions
  from the frontend")
- **Date:** 2026-12-13
- **Deciders:** Product owner (2026-12-13: "ADRs are backend decisions; users should only see the
  actual explanations"), engineering (scope of "internal reference", enforcement)
- **Decided by:** product owner (no ADRs in the UI, explanations instead), engineering (marked)
- **Amends:** ADR-0012 (what goes into the de/en text files)
- **Decision IDs:** ADR-0052 (references ADR-0012, ADR-0019, ADR-0040)

## Context

Some user-facing texts name decision records, e.g. the compliance messages for the creator rule
("No creator assigned (warning, ADR-0019)") and the metadata links hint ("— ADR-0015"). An ADR id
tells a user nothing: it points to an engineering document they cannot see. On 2026-12-13, 12
strings did this (6 in each language), all in `src/locales/*.json`; no component rendered an ADR id
from code.

## Decision

1. **User-facing text never names internal references** — ADR ids, ticket ids (`T-…`), test ids
   (`TEST-…`), feature ids, or "product owner / supervisor" notes. This covers everything a user
   can see or hear: locale strings, labels, tooltips (`title`), placeholders, `aria-*` text, toasts,
   dialogs and exported text TALOS adds to documents. *(scope: engineering)*
2. **Users get the explanation instead:** what is wrong or what happens, why it matters, and what
   to do — in plain words. A rule's severity stays visible ("warning"), and a rule that TALOS adds
   on top of OSCAL may still say "TALOS rule", since that is a fact users can act on.
3. **Decision ids stay where engineers look:** code comments, test headers, structured logs
   (`decision_ids`), `docs/` and commit messages.
4. **Enforced by a guard test** *(engineering)*: the de/en files and rendered component text must
   not contain `ADR-\d{4}`, `TEST-[A-Z]` or ticket ids. Added with the implementation ticket; this
   ADR joins `adr_coverage_required` then.

## Consequences

**Positive:** messages read as help, not as references to documents users cannot open; one rule
for all future texts, checked automatically.
**Negative:** a support question can no longer be traced to an ADR from the screenshot alone —
the log line of the same event carries the `decision_ids` instead.

## Tests
Planned with the implementation ticket: a guard test over the locale files and rendered UI text.
