# ADR-0065: BSI Library — Search, Filters and Ranking

- **Status:** Approved — §1 amended 2026-12-26 (mappings preselected)
  — amended by ADR-0112 (filter by publisher)
- **Date:** 2026-12-21
- **Deciders:** Product owner (todo "BSI library with filters and search"; plan and Q1–Q4 approved
  2026-12-21), engineering (marked)
- **Amends:** ADR-0005 and ADR-0039 §2 (no advanced toggle, no read-only badge), ADR-0010 (library entries carry
  their type's colour), ADR-0045 (older spellings of `keywords`; keyword filter is one of four)
- **Decision IDs:** ADR-0065 (references ADR-0046, ADR-0064)

## Context

The library page was an alphabetical list with a keyword filter and an "advanced" switch. BSI's documents
import each other, which says something about their weight, but the page did not use it.

## Decision

### 1. Search and filters
One search field over file title, official title, keywords, target group, norm and remarks; every word must
occur. Filters: type, keyword, target group (`scope_target_audience`), norm (`scope_implements_norm`), each a dropdown with checkboxes on one bar;
the button says how many values are selected (PO 2026-12-22). Values
of one filter are alternatives, different filters combine; an empty filter shows everything. The type filter
replaces the advanced switch: user catalogs, component-definitions and, since 2026-12-26 (PO, F5), mappings are preselected. Matches of other
types are counted, with a button that shows them. A match found only in the remarks shows the passage.

### 2. Older BSI spellings count
`Keywords`, `norm`, `scope-norm`, `target-audience` and `scope-audience` are read like today's names (BSI lists
them as outdated). Norms are compared in one spelling: "Paragraph 44 Abs.1 BSIG" is "§ 44 Abs. 1 BSIG".

### 3. Order
The Grundschutz++ catalog (document-id `ebe77c16-…`) is first whenever it matches; its profile, which shares
the id, is not pinned. Then by rank, then user catalogs, component-definitions, the rest, each by title.

**Rank** is PageRank (damping 0.85) over the references between library documents: profile imports, imported
component-definitions, control sources, mapping sources and targets. A document counts once per target,
however many requirements use it. References resolve with the shared resolver (ADR-0064), so by file name and
title too. Documents sharing a document-id (a profile and its resolved catalog) share an ambiguous vote; any
other ambiguity gives none *(engineering)*. An entry says how many library documents use it.

### 4. Computed when the index is generated *(engineering)*
`npm run gen:library-index` writes rank and use count into `library-index.json` and the remarks into
`library-remarks.json`, which loads with the page, not with the app shell. If it fails to load, the search
works without remarks and says so.

### 5. Look
Blue for catalogs, profiles (the lighter blue of ADR-0010) and mappings; green for component-definitions.
Adopt buttons on the right. No read-only badge: everything there is read-only, as the intro says.

## Consequences

**Positive:** documents can be found by content; the order reflects how BSI builds its documents.
**Negative:** today the rank separates few entries: five documents are used by others, the rest tie. Rank and
remarks are as fresh as the index.

## Tests
TEST-LIB-09 (rank, details), TEST-LIB-10 (search, filters, order), TEST-LIB-11 (page), TEST-LIB-12 (E2E).
