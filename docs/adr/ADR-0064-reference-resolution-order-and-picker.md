# ADR-0064: Reference Resolution — Order, Picker and Open References Everywhere

- **Status:** Superseded by [ADR-0067](ADR-0067-reference-requirements-and-resolution.md)
- **Date:** 2026-12-21
- **Deciders:** Product owner (2026-12-21: one common helper; order document-id, path, file name, title;
  otherwise an open reference resolved by hand in a searchable picker; workspace before BSI library, origin
  shown; reused by profiles, component-definitions, assessments), engineering (marked)
- **Amends:** ADR-0054 §1–§4 (order, dialog, remembered choice, export), ADR-0057, ADR-0058, ADR-0059 (their
  references can be resolved by hand)
- **Decision IDs:** ADR-0064 (references ADR-0013, ADR-0040, ADR-0043, ADR-0054, ADR-0063)

## Context

ADR-0054 gave TALOS one resolver, but BSI's component-definitions still named catalogs it could not find:
`attachment:<file>` links were not read as file names, and the library index knew only titles derived from
file names. The picker was an unsearchable list of workspace documents. Component-definition read pages and
all assessment documents had no way to resolve a reference. A chosen version did not stick: both versions
share their document-ids, so the reference stayed ambiguous.

## Decision

### 1. One resolver, one order (`src/data/referenceResolution.ts`)
1. **choice** — the record the user picked earlier (§4);
2. **document-id**;
3. **root uuid** *(engineering: kept from ADR-0054, TALOS's own older form)*;
4. **path** — the library path a link points to;
5. **file name** — of any link, `attachment:` links included;
6. **title** — for library entries BSI's official title or the one derived from the file name.

The whole order runs over the workspace first, then over the BSI library index. The first step with a match
decides; several matches are ambiguous. No feature matches references itself.

### 2. No match is an open reference
Unresolved, ambiguous and library-only references are open. They stay in the document as written and are
derived from it (`src/data/artifactReferences.ts`), so the list is never stale. Component-definitions
(imports, control sources), assessment plans (SSP), results (plan) and POA&Ms (SSP, results) list them above
the tabs of the read page (`<OpenReferences>`); profiles and SSPs keep theirs on the tab concerned. An
absolute URL nothing matches is recorded, not open (ADR-0054).

### 3. The picker
"Resolve…" lists every document of a fitting type: workspace first, then BSI library documents the workspace
does not have, each marked with its origin. Its search field matches title, root uuid, document-id and
keywords; every word must match. Picking a library document imports it first. The compliance gate and the
cycle checks apply as before.

### 4. A choice sticks *(engineering)*
Besides the target's document-ids the resource records the chosen record (TALOS prop `resolved-record`). It
wins while that record exists; without it the normal order applies. Exports drop it: it means nothing outside
the workspace.

### 5. Links between assessment documents need an id *(engineering)*
Results → plan and POA&M → results resolve automatically only by choice, document-id or uuid: two runs often
share a title, and a wrong match would file findings under the wrong run. A path, file name or title match is
offered in the dialog as a suggestion and stays open until the user confirms it.

## Consequences

**Positive:** most BSI component-definitions find their catalog; one place to fix a reference on every page.
**Negative:** a title is weak evidence; two documents with one title are ambiguous, never guessed. The
`unresolvedReferences` store (ADR-0014) is still written by two editors but read by nothing (tech debt).

## Tests
TEST-REF-08 (order, choice), TEST-REF-09 (references of every type), TEST-REF-10 (picker), TEST-REF-11
(read pages), TEST-REF-06 (E2E).
