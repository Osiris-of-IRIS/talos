# ADR-0016: Reusable Control-Display Helper

- **Status:** Approved; §2/§3 amended 2026-12-13 by ADR-0051 (full statements, param precedence, choices); §4 amended 2026-12-24 (tooltip on demand)
- **Date:** 2026-07-02
- **Deciders:** Human supervisor, engineering
- **Decision IDs:** ADR-0016 (references ADR-0008, ADR-0009, ADR-0010, ADR-0011)

## Context

Controls are referenced throughout the app (component-definition `implemented-requirements`,
SSP `implemented-requirements`, profiles). Wherever a control is shown we want one consistent,
compact rendering rather than ad-hoc markup. The supervisor specified the exact presentation,
confirmed against BSI catalog data (`{{ insert: param, <id> }}` insertions; `alt-identifier`
prop = uuid; `class`; statement/guidance `parts`).

## Decision

A single reusable helper — pure functions in `src/models/controlDisplay.ts` and a
`<ControlDisplay>` component (`src/features/shared/`) — renders a resolved OSCAL `control`:

1. **Headline:** `{label} {title}`, where **label** is the control's `prop name="label"` value,
   falling back to `control.id` when absent (BSI controls carry no `label`, so the id is shown).
2. **Statement:** the control's `statement` part prose, truncated to the **first 180 characters**
   (measured on the display string after insertions are resolved).
3. **Parameter insertions:** occurrences of `{{ insert: param, <param-id> }}` are replaced with
   `< {value} >`, where value = the resolved param **values** (from the referencing
   `set-parameters`, else the param's own `values`) or, if none, the param **label** (else id).
   These tokens are coloured with the **params accent** (ADR-0010/0011, `#f97316`) via a
   `control-param` class.
4. **Tooltip (hover/focus):** shows the control `id`, `uuid` (= the `alt-identifier` prop),
   `class`, and **all** parts (each part's name + prose).
5. **Headline click → external viewer:** opens the catalog in the BSI Stand-der-Technik-Viewer
   in a new tab (ADR-0008). The concrete viewer href is supplied by the caller (the resolution
   layer owns how the catalog URL is built); when absent, the headline renders as plain text.

Rendered prose goes through the safe markup renderer (ADR-0009). The component is decoupled from
catalog resolution: it takes an already-resolved `control` plus optional `set-parameters` and a
viewer href, so it is reused unchanged by every feature.

## Amendment (2026-12-12): label rule and `<ControlRef>`
Decided by: product owner (todo "Show the control label, not the id", answers of 2026-12-12).

- **§1 label rule, refined:** the label is an OSCAL `label` prop (no `ns`, or OSCAL's own
  `http://csrc.nist.gov/ns/oscal`), non-blank, trimmed. A label without `class` wins over a classed
  one (NIST ships `class: sp800-53a` variants); else the first classed one; else `control.id`.
  BSI's new content uses `_{uuid}` ids and puts the positional name (`SENS.4.1.2`) in `label`; older
  content has no label and a readable id. Both forms keep working (PO).
- **§6 `<ControlRef>`:** wherever a `control-id` is shown without a full `<ControlDisplay>` (SSP
  editor requirement rows, the unresolved fallbacks on the SSP, component-definition and profile
  detail pages, aria texts), `src/features/shared/ControlRef.tsx` shows the label and puts
  `id: …` — plus `referenced as: …` when the document used the ADR-0021 `_{uuid}` form for an
  old-form control — in the native `title` tooltip and in screen-reader text (PO: native tooltip).
  An unresolved id is shown as written with a localized "not found in the workspace catalogs";
  while no catalogs are loaded it says nothing about resolution. Pure part: `describeControlRef`.
- **Inputs keep the id (PO):** a control-id field's value stays the OSCAL `control-id`; the label
  shows in the typeahead results (`{label} {title}`) and in the row heading next to it.
- **Guard:** a source test fails if a `.tsx` renders `{x.controlId}` as JSX text.

Tests: TEST-CTRL-03 (`tests/models/controlLabel.test.ts`), TEST-CTRL-04
(`tests/features/controlRef.test.tsx`), fixture `tests/data/bsi/kernel-labelled-excerpt.json` (BSI Kernel
excerpt in the new form).

## Amendment (2026-12-19): one rule for controls and groups
Decided by: product owner (labels are the human-readable identifier of controls **and groups**; show
the label, else the id; one reusable helper). Mechanics: engineering.

- **§1 for groups too:** `getReadableId` (`src/models/readableId.ts`) is the only place that decides
  what a control or group is called; `getControlLabel`, `<ControlRef>`, `<ControlDisplay>` and the new
  `<GroupHeading>` use it.
- **BSI's namespace counts:** OSCAL 1.2.3 allows no plain `label` on a profile group, so BSI writes it
  in its own namespace there, and the catalogs resolved from those profiles keep it. An OSCAL label
  still wins; labels in other namespaces are ignored.
- **§6 for groups:** `<GroupHeading>` shows the label and title, with the id on hover. Compliance issue
  paths, parameter warnings and the profile's Modify diagnostics name controls and groups the same way.
- **Unchanged:** input fields keep the id (PO, 2026-12-12), and labels are never used to match
  anything (ADR-0055 §1).

Tests: TEST-CTRL-05 (`tests/models/readableId.test.ts`), TEST-CTRL-06
(`tests/features/groupHeading.test.tsx`, with a source guard).

## Amendment (2026-12-19, second): parameters and compliance messages
Decided by: product owner (parameters: label instead of id, id on hover; messages: look the label up).

- **Parameters** are shown by their `label`, else their id: `<ParamRef>`
  (`src/features/shared/ParamRef.tsx`) with the id on hover and in screen-reader text; aria texts and
  parameter warnings use `getParamName`. A parameter's label describes its value and is not unique, so
  the hover id matters. Input fields keep the id (PO, 2026-12-12). *(last two: engineering)*
- **Compliance messages** name an implemented requirement or alter by its control's label.
  `loadControlNames` (`src/data/controlNames.ts`) reads the catalogs only if a message needs a name and
  falls back to the id. *(engineering)*

Tests: TEST-CTRL-07 (`tests/features/readableNames.test.tsx`).

## Amendment (2026-12-24, v0.54.0): the tooltip is built when it is shown
Decided by: product owner (plan of v0.54.0, Q5). Mechanics: engineering.

§4's tooltip was built for every control in advance and only hidden: 80 % of the elements of a list of 1,000 controls. `useTooltip`
(`src/shared/useTooltip.ts`) says when it is there: while the mouse is over the control or the tooltip, or the focus is in it, until
Escape. While shown it describes the control for screen readers (`aria-describedby`).

Tests: TEST-CTRL-02, TEST-LONGLIST-E2E-01.

## Consequences

**Positive:** one consistent, accessible control rendering; param substitution and colouring are
centralized and testable; viewer hand-off matches ADR-0008.
**Negative:** requires the control to be resolved from a (cached) catalog first — a separate
concern; until catalog resolution exists, callers pass controls they already hold.

## References
- BSI catalog data (insert syntax, `alt-identifier`, parts). ADR-0008 (viewer), ADR-0009
  (markup), ADR-0010/0011 (params colour/symbols). Model: `src/models/control.ts`.
