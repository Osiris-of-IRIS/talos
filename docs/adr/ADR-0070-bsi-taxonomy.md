# ADR-0070: BSI's Taxonomy on Catalogs and Groups

- **Status:** Approved
- **Date:** 2026-12-22
- **Deciders:** Product owner (ticket #10d, 2026-12-22), engineering (marked)
- **Amends:** ADR-0039 (index field `taxonomies`), ADR-0047 §5 (Groups tab of a catalog)
- **Decision IDs:** ADR-0070 (references ADR-0043, ADR-0061)

## Context

BSI publishes a mapping to a three-level taxonomy (for example Detect › Security Operations › Security
Analytics) for the Kernel and the Grundschutz++ catalog and their top-level groups
(`documentation/taxonomy_mappings/<document-id>.taxonomy.json`). It maps no single controls.

## Decision

1. **Shown and filtered on the catalog's Groups tab** (PO): the catalog's paths, each top-level group's first
   levels, its paths when opened, and a filter over the three levels. All chosen levels must lie on one path.
2. **Live with a bundled fallback** (PO): the live file is loaded once per session, one attempt, 5 s; otherwise
   the copy in `schemas/bsi/taxonomy/`. A catalog without a mapping causes no request.
3. *(engineering)* **Found by document-id.** The mapping also names a root uuid, but that of the version it was
   made for: both files (@ `6d4a2b8`) are older than their catalogs. Groups match by id, else alt-identifier.
4. *(engineering)* **Missing mappings are named.** Two Grundschutz++ groups ("Rahmenwerk des Risikomanagements",
   "Risikobehandlung") have none yet; they say so, and an active filter says how many groups it hides for that.
5. *(engineering)* **No filter on the library page.** Both mapped catalogs have the same values on levels 1
   and 2, so it would not tell them apart.
6. *(engineering)* Names are shown as published, in English: BSI's definitions file is not public yet.

## Consequences

**Positive:** a large catalog can be narrowed by topic. New mappings appear after the index is regenerated.
**Negative:** the filter ends at top-level groups. A profile based on these catalogs shows no taxonomy.

## Observability
`BSI taxonomy loaded` (`documentId`, `groups`, `durationMs`), a warning when the bundled copy is used; failures
count as `bsi-taxonomy` in `getUpstreamStats()`.

## Tests
TEST-TAX-01 (file, matching, loading), TEST-TAX-02 (page), TEST-TAX-03 (E2E under the real CSP); harness
`schema-snapshot`.
