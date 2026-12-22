# ADR-0071: Mapping Collections — Read-Only

- **Status:** Approved — amended by ADR-0073 (mappings are used for related controls and coverage; a UUID is found in any catalog) and ADR-0075 (starchart)
- **Date:** 2026-12-22
- **Deciders:** Product owner (2026-11-16, Q11: read-only; 2026-12-22: §2 order and scope, §3), engineering (marked)
- **Amends:** ADR-0039 §2 (mapping collections can be adopted), ADR-0067 §3 (their references), ADR-0004 (a store)
- **Decision IDs:** ADR-0071 (references ADR-0021, ADR-0040, ADR-0047, ADR-0055, ADR-0067)

## Context

BSI publishes how ISO/IEC 27001:2022 Annex A and IT-Grundschutz 2023 relate to Grundschutz++ as OSCAL mapping
collections. TALOS listed them as "not supported yet". Facts (@ library index 2026-12-22):
- Neither source catalog (ISO 27001, IT-Grundschutz 2023) is where the files point to.
- The ISO file has two provenance fields OSCAL does not know, so it is not schema-valid.
- Targets in the Kernel are written with old ids (`SENS.11.1`) that no longer exist; all have an `alt-identifier` that
  does. More than 100 of those old ids are today the label of *another* control.

## Decision

### 1. Read, not edit
A document type like the others: upload, BSI library, list, read page, download, delete, schema check. The read
page shows the mapped controls with search and a relationship filter, the controls without counterpart, and how the
mapping was made. No editor, and no later step uses a mapping yet.

### 2. Finding a mapped control (PO)
Only in the catalog or profile the mapping names, found through the shared reference resolution (ADR-0067): by **id**,
then **`alt-identifier`**, then **label**. If the document or the control is not found, the reference's own label is
shown, else its id. *(engineering)* A label two controls share finds neither. A control found by label only is marked,
because the label may have moved. This is for display; stored references still match by id only (ADR-0055).

### 3. A missing catalog is a warning (PO)
A mapping's source and target are listed as open references with import and "Resolve…", but never make it
non-compliant: nothing is built on it. Schema errors count as everywhere.

## Consequences

**Positive:** users see what their Grundschutz++ work means for ISO 27001, in today's control names.
**Negative:** source controls show as bare ids until the user loads such a catalog. A mapping of the Kernel does not
resolve through the Grundschutz++ catalog, although it holds the same controls: the Kernel must be imported.

## Tests
TEST-MAP-01 (resolution, references, store), TEST-MAP-02 (pages), TEST-MAP-03 (E2E), TEST-SCHEMA-01/02, TEST-LIB-06.
