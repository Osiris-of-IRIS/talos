# ADR-0097: Tailoring by BSI's Attributes

- **Status:** Approved
- **Date:** 2026-12-24
- **Deciders:** Product owner (ticket #13, answers Q1–Q6 of 2026-12-24, decision of 2026-11-16; v0.53.0 and v0.54.0: plans approved 2026-12-24), engineering (marked)
- **Amends:** ADR-0032 §3, §4 (checklist and target-object picker), ADR-0035 (threats are read in one place), ADR-0038 (filter of the read pages), ADR-0078 §4 (filter of an SSP)
- **Decision IDs:** ADR-0097 (references ADR-0039, ADR-0055, ADR-0057, ADR-0082, ADR-0086, ADR-0088)

## Context

Whoever tailors Grundschutz++ thinks in security levels and threats, but the checklist only searched text, and 784 controls of the normal
level meant 784 clicks. BSI's user catalog (1014 controls, 2026-12-24) has a security level, a modal verb and an effort on every control.
99 controls, 81 of them MUSS, have no threats and no protection goals: a filter by threat would hide them without a word.

## Decision

1. **Security level and threats first; modal verb, effort and protection goals under "More filters" (PO).** Values of one attribute are
   combined with OR, attributes with AND. An attribute the source does not have is not offered.
2. **A filter narrows the view, it does not select (PO).** "Select all shown" and "Deselect all shown" do that. What is selected stays so
   when a filter hides it, and the page says how many that are.
3. **Controls without a value are hidden, counted and named (PO)**, with a checkbox to show them. One that contradicts another chosen
   attribute is not counted.
4. **In the assistant's target-object mode the filter decides what goes into the profile (PO)**, as "Product description only" does.
5. **The profile stores control ids, not the filter (PO).** The assistant fills an empty scope field "security level" (ADR-0088) if exactly
   one level was filtered and every control it includes has that level.
6. *(engineering)* **One reader:** `src/models/controlAttributes.ts` knows BSI's names and where they stand; risk coverage and POA&M use it
   too. A prop in a foreign namespace is not BSI's.
7. *(engineering)* **One place:** the filter belongs to `<ControlSelectionChecklist>`, so the profile editor (include and exclude) and "Add
   controls" of a plan have it as well.
8. *(engineering)* **Names of threats** load when the list of threats is opened first. Without them TALOS shows the ids and says why (ADR-0039).
9. *(engineering)* Protection goals offer 1 ("contributes") and 2 ("central"), not 0 ("no effect"). BSI calls them legacy data.
10. **The read pages of catalogs (tab "Controls") and profiles have the filter as well** (v0.53.0, PO). A catalog keeps it in its address
    (`?tab=controls&threats=G+0.18`), so a page can link to it. A value the catalog does not have is offered with 0, never ignored. An
    id a profile's source does not know counts as a control without a value.
    **10a. So have the controls of an SSP** (v0.54.0, PO), beside the status and also in the address; each filter counts what the other
    leaves. If a threat is chosen, the page says how many controls against it the SSP does not have at all, and links to the catalog:
    the SSP's own list cannot show them. (Since ADR-0098 they count as open only when the baseline asks for them.)
11. **A selection says what it lacks (v0.53.0, PO).** BSI links controls that require others (`rel=required`). The include list of the
    profile editor and both ways of choosing in the assistant name the missing ones and who requires them, and take them along in one
    click, with everything they require in turn. In the target-object mode this is a checkbox, as the choice there is a rule.
    It never blocks saving. What another import brings is not missing; what the import excludes, or was withdrawn, is not asked for.
    Groups and assessment plans have no notice: there a missing control is often intended.
12. **Long lists of controls stay whole; the browser skips the rows out of sight (v0.53.0, PO)** with `content-visibility`
    (`src/shared/skipOffscreen.css`). In the build users get, 1,014 controls appear in 0.16 instead of 0.21 s, and after "Reset filters" in 0.09 instead of 0.14 s.
13. **A list that excludes says what others need (v0.54.0, PO).** It names the excluded controls that one that stays requires, also
    along a chain of excluded ones, and takes them off the list in one click. It never blocks saving, and is silent about what another
    import brings.

## Alternatives considered

- **Store the filter in the profile:** OSCAL's `matching` only knows patterns of ids, and new controls would come in unseen.
- **Show controls without a value always:** then a filter by one threat lists 99 controls that have nothing to do with it.
- **Load rows while scrolling, or keep only the visible ones in the page:** faster still, but the browser's text search and screen
  readers would miss the rest.

## Consequences

**Positive:** a profile of one security level takes three clicks. **Negative:** controls BSI adds later are not selected by themselves; the
version dialog names them (ADR-0055).

## Tests
TEST-ATTR-01 (reading, filter, 1,000 controls), TEST-ATTR-02 (checklist, target objects, assistant), TEST-ATTR-03 (read pages), TEST-ATTR-04 (SSP), TEST-PREREQ-01/02, TEST-PREREQ-E2E-01 (prerequisites), TEST-LONGLIST-E2E-01, TEST-ATTR-E2E-01.
