# ADR-0050: Apply a Profile's Modify (Alters and Set-Parameters) at Resolution

- **Status:** Approved — §2 amended 2026-12-13 by ADR-0051 (constraints and guidelines appended)
- **Date:** 2026-12-13
- **Deciders:** Product owner (follow-up ticket "apply alters in the resolved view", answers of
  2026-12-13 to Q4–Q6), engineering (matching rules, data shape, SSP lookup)
- **Decided by:** product owner (apply everywhere, merge set-parameters now, warn on unmatched alters
  without a compliance issue, show the tailored control with markers), engineering (marked)
- **Amends:** ADR-0032 §5 (the effective control set is tailored, not only selected), ADR-0047 §6
  ("alters are shown, not applied" no longer holds)
- **Decision IDs:** ADR-0050 (references ADR-0016, ADR-0021, ADR-0032, ADR-0047)

## Context

`resolveProfileEffectiveControls` picked the controls a profile selects and ignored its `modify`, so
every view (profile pages, SSPs, component-definitions with a profile source) showed the catalog's
untailored text and blank parameters — BSI's tailored requirements read as placeholders.

## Decision

### 1. One pure function, applied at resolution (PO Q4)
`applyProfileModify(controlsById, modify)` (`src/models/profileModify.ts`) returns new, tailored
controls and never mutates its input (catalog controls are shared objects). The resolver applies a
profile's own `modify` after its imports are selected; a profile-sourced import is resolved
(selection + its modify) first, so OSCAL's order holds — the importing profile's values win.
Dual keys (ADR-0021) keep pointing at one tailored object. The resolver also returns the untailored
selection (for the profile editor, whose inputs edit the profile's own entries) and diagnostics.

### 2. Set-parameters merge into the control's params (PO Q4)
For the param with that id: `values`, `label`, `usage`, `select`, `class`, `remarks` replace;
`props` and `links` are appended. A param has `values` or `select`, never both (OSCAL choice):
set values drop the select, a set select drops the values. Alters run first, then set-parameters, so a set-parameter can
set a param that an alter added. *(order: engineering)* The Parameters ticket keeps the rest (statement renderer, an SSP
by-component's values, nested params).

### 3. Alters *(matching rules: engineering, per the OSCAL profile-resolution spec)*
- **removes** remove every param, prop, link or part anywhere in the control whose fields match
  all given criteria: `by-id` (param/part id), `by-name` (prop/part name), `by-class`, `by-ns`
  (prop/part ns), `by-item-name` (`param`, `prop`, `link`, `part`).
- **adds:** without `by-id`, `starting`/`ending` add to the control (before/after without `by-id`
  count as starting/ending); a `title` replaces the control title. With `by-id` (a part or param):
  `before`/`after` insert next to it, `starting`/`ending` add inside a part. Params, props, links and
  parts of the add are all inserted.

### 4. Unmatched alters warn (PO Q5)
An alter for a control outside the set, a remove that matches nothing, an add whose `by-id` is not
found and a set-parameter for an unknown param are returned as diagnostics. The Modify tab lists
them and logs one warning per change (`event: profile_modify_unmatched`, `decision_ids:
["ADR-0050"]`) — only once every import resolved, since before that every alter looks unmatched. They are not compliance issues: OSCAL leaves it to the resolver.

### 5. Display (PO Q6)
The Modify tab shows each control as tailored: all parts, those added by this profile marked
"added", plus a list of what its removes took out. SSP views resolve a requirement's control through
the SSP's import profile first (then any catalog, as before); component-definition views through
the control-implementation's `source` first.

## Consequences
**Positive:** tailored values and text appear in every view; one implementation, unit-tested
against the spec's cases.
**Negative:** the editor works with two control sets (tailored for display, untailored for
editing); resolution cost grows with the number of alters/set-parameters (one clone per tailored
control, an id index per resolution).

## Tests
TEST-MODIFY-01 (`tests/models/profileModify.test.ts`), TEST-MODIFY-02
(`tests/data/profileModifyResolution.test.ts`), TEST-MODIFY-03
(`tests/features/tailoredControls.test.tsx`), TEST-MODIFY-E2E-01 (`tests/e2e/tailoredControls.spec.ts`).
