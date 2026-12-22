# ADR-0062: Document Versions and What TALOS Writes — Root UUID, Document-id, Timestamps, Group Labels

- **Status:** Approved
- **Date:** 2026-12-21
- **Deciders:** Product owner (2026-12-21, ticket #10c), engineering (mechanics, marked)
- **Decided by:** product owner (§1, §2 rule, §3, §4), engineering (everything marked)
- **Amends:** ADR-0043 §3, §5 and ADR-0046 §2 (document-id no longer the artifact uuid; the export's root
  uuid is the version's), ADR-0054 §4 (assessment documents are portable targets), ADR-0047 §6 (groups),
  ADR-0058, ADR-0059 (plan and results found through the shared resolver)
- **Decision IDs:** ADR-0062 (references ADR-0055, ADR-0061)

> **Amended by ADR-0072 (2026-12-22)**, §2: a save also sets `last-modified` and the version.

## Context

In OSCAL, `metadata.document-ids` stays the same across versions and the root `uuid` names exactly one
version (PO; BSI's data model guide says the same and wants the two to differ). TALOS gave a new document
the same value for both and exported every version with the same root uuid. It also wrote milliseconds
into timestamps, which BSI's rules reject (ADR-0061).

## Decision

### 1. Document-id (PO)
A document created in TALOS gets a random document-id of its own. Existing documents keep theirs. A file
imported without any still gets the uuid it arrived with *(engineering: so two workspaces that import the
same file give it the same document-id)*.

### 2. A new root uuid for every version (PO)
*(engineering)* Every change saved in TALOS gives the record a new `versionUuid`, and exports write it as
the root `uuid`. An import brings its own, so an unchanged document is exported with the uuid it came
with. `uuid` and `artifact.uuid` remain the record's key in IndexedDB, addresses and references inside the
workspace, and never change. The one place that sets it for edits is `ArtifactRepository.update`; the one
place that writes it is `toPortableRecord`. Records without it export `artifact.uuid`.

### 3. Timestamps (PO)
`nowTimestamp()`: UTC with whole seconds. Timestamps already in documents are not rewritten: they are part
of the version's identity (ADR-0043 §2).

### 4. Profile groups (PO)
A new group gets the id `_<uuid>` and the same uuid as `alt-identifier`; the editor edits its `label`
instead of its id. Both are BSI-namespace properties, because OSCAL 1.2.3 allows neither on a profile
group. Groups that already exist keep their id.

### 5. References between assessment documents (engineering)
Results found their plan, and POA&Ms their results, by the record uuid. In another workspace that worked
only because the document-id had the same value. They now use the shared resolver, by ids only (two runs may share a title), and plans and results
are portable targets, so an export names them by document-id.

## Consequences
**Positive:** other tools can tell TALOS's versions apart; TALOS's timestamps follow BSI's rules.
**Negative:** two saves within one second look like the same version when compared by version and
timestamp; results and POA&Ms exported by earlier versions name plan or results by uuid only and still
resolve where the target kept that uuid.

## Tests
TEST-DOCVER-01; TEST-IDENT-03 and the profile group tests updated.
