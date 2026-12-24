# ADR-0072: BSI's Version Strategies — Timestamp, Autosemver, Manual

- **Status:** Approved
  — amended by ADR-0092 (entries in the history of a document)
- **Date:** 2026-12-22
- **Deciders:** Product owner (backlog ticket; answers of 2026-12-22), engineering (mechanics, marked)
- **Decided by:** product owner (§1, §2, §3 rules, §5), engineering (everything marked)
- **Amends:** ADR-0062 §2 (a save also sets the version), ADR-0041 (section `documents`), ADR-0063 §3
- **Decision IDs:** ADR-0072 (references ADR-0033, ADR-0043)

## Context

BSI's field documentation (`OSCAL-Felder-BSI.md` §1.4 @ 6d4a2b8) says the spelling of `metadata.version`
shows how it is managed: a timestamp equal to `last-modified`, `autosemver-MAJOR.MINOR.PATCH`, or free text.
TALOS started every document at `1.0.0` and never changed the version on a save.

## Decision

### 1. The spelling is the strategy (PO)
Nothing else is stored. Existing documents keep their strategy: `1.0.0` stays manual, a BSI document with a
timestamp gets a new one when it is saved in TALOS. *(engineering)* Any ISO date-time counts as a timestamp,
also with a fraction or an offset; a date alone is free text.

### 2. The version changes on every save (PO)
| Strategy | On save |
|---|---|
| timestamp | the same value as `last-modified` |
| autosemver | increased, see §3 |
| manual | unchanged; only the user edits it |

BSI increases autosemver on publication and marks what is not published yet with `-draft`. TALOS has no
publication step, so every save counts as one (PO); TALOS never writes `-draft` and drops it on the next save.

### 3. Autosemver (PO)
Compared with the stored version, added or removed entries decide; everything else is PATCH.

| Document | MAJOR | MINOR |
|---|---|---|
| Profile (BSI) | groups | selected or excluded controls |
| Component-definition (BSI) | components | implemented requirements |
| SSP | components | implemented requirements |
| Assessment plan | – | controls to assess |
| Assessment results | results | findings |
| POA&M | – | items |

### 4. Mechanics *(engineering)*
`src/models/documentVersion.ts` holds the rules. `ArtifactRepository.update`, the one place edits are saved
(ADR-0062 §2), sets `last-modified` and version together; callers no longer do. Imports are not edits and keep
theirs. The cost is linear in the document's entries.
Switching: to autosemver continues a plain number (`1.4` → `autosemver-1.4.0`), else starts at 1.0.0; the
number shown is the one the next save writes. To manual drops the `autosemver-` prefix, or starts at `1.0.0`
after a timestamp. Going back to the strategy the editor was opened with restores that version.

### 5. Setting, dropdown, examples (PO)
The setting `documents.versioning` (default `timestamp`) is the strategy of new documents, in the settings
file too; files without it load with the default, so its version stays 1. A dropdown next to the version field
of every editor changes it for one document; the field can be typed in only when manual. The shipped example
documents use autosemver. *(engineering)* Catalogs and mappings have no editor and show their version only.

## Consequences
**Positive:** every saved change has its own version, also without the user thinking of it.
**Negative:** autosemver numbers grow faster than BSI's, because each save counts. Example documents already in
a workspace keep `1.0.0` until the example is loaded with Replace.

## Tests
TEST-DOCVER-02 (rules, saving, defaults), TEST-DOCVER-03 (editor and settings page), TEST-DOCVER-E2E-01,
TEST-USET-01 (setting), TEST-EXDOC-01 (examples).
