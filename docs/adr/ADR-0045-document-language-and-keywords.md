# ADR-0045: Document Language and Keywords (BSI Props, TALOS Namespace on Export)

- **Status:** Approved
- **Amended by ADR-0065:** `Keywords` is read like `keywords`; keywords are one of four library filters.
- **Date:** 2026-12-12
- **Deciders:** Product owner (2026-12-12: BSI writes `language` and `keywords` as metadata props;
  accept them in any namespace on import, write them in the TALOS namespace on export; Q1–Q6 below),
  engineering (everything marked as an engineering choice)
- **Decided by:** product owner (§1–§5 scope and rules), engineering (module layout, editor commit on
  blur, generator copy of the rule)
- **Amends:** ADR-0044 (strict TALOS-prop reading does not apply to these two names), ADR-0040 /
  `buildExportDocument` (one more export normalization), ADR-0039 (index entries gain two fields)
- **Decision IDs:** ADR-0045 (references ADR-0012, ADR-0039, ADR-0040, ADR-0044)

## Context

The backlog item "Language and keywords" asked TALOS to note when a document's language differs from
the UI language and to filter the library browser by `metadata.keywords`. OSCAL 1.2.3 `metadata` has
neither field. BSI adds them as metadata props in its own namespaces: `language` (e.g. `de`, seen in
the "Stand der Technik Kernel" sample of 2026-12-10, namespace
`https://github.com/BSI-Bund/Stand-der-Technik-Bibliothek/tree/main/documentation/namespaces`) and
`keywords` (live Grundschutz++, namespace `https://bsi.bund.de/ns/sdt`). Namespaces differ between
BSI files and may change.

## Decision

### 1. Reading: any namespace (PO)
`src/models/documentProps.ts`: `getDocumentLanguage(props)` — the TALOS-namespace prop first, else the
first non-blank `language` prop in any namespace, trimmed. `getDocumentKeywords(props)` — every
`keywords` prop in any namespace, each value split on commas, trimmed, empties and case-insensitive
duplicates dropped, first spelling kept (Q2).

### 2. Writing: TALOS namespace, one prop per keyword (PO, Q1, Q2)
`withDocumentLanguage` / `withDocumentKeywords` replace *every* prop of that name (any namespace) with
TALOS-namespace props: one `language`, one `keywords` prop per keyword. `buildExportDocument` applies
`normalizeDocumentProps` to `metadata.props` of every export (download, bulk zip, compliance check:
one place), so a BSI document exports with the same values in the TALOS namespace and no foreign
copy; all other props are untouched. The stored artifact is not changed.
The names are deliberately **not** in `TALOS_PROP`: they are shared with BSI, and "language" /
"keywords" are ordinary words in other code that TEST-NS-01's source guard would flag. *(engineering)*

### 3. Language note (PO, Q3)
`<LanguageNote>` (`src/features/shared/`) appears when the document's primary language subtag
(`de-DE` → `de`) differs from the UI language: a full sentence on the SSP, profile and
component-definition detail pages; a compact `🌐 de` marker with the sentence as tooltip in the
catalog list and the library browser. Language names come from `Intl.DisplayNames` in the UI
language; an unknown tag is shown as written. No note without a language prop.

### 4. Editing (PO, Q4)
The shared metadata editor gains *Language* and *Keywords (comma-separated)* fields. Keywords are
committed on blur, so a trailing comma survives typing. *(engineering)*

### 5. Library index and keyword filter (PO, Q5, Q6)
`tools/libraryLayout.mjs`' `documentMetaFromOscal` reads both props with the same rule (plain Node
cannot import the TS module; TEST-LIB-08 compares the two on shared cases) *(engineering)*;
`gen-library-index.mjs` reads every indexed document (clone mode: from disk; API mode: one raw fetch
each) and index entries gain optional `language` and `keywords`. The index was regenerated from BSI
`main` @ 685defc (2026-12-08): 24 entries (new: Webserver catalog and profile); Grundschutz++ catalog
and profile carry the keyword "Information Security Management System"; no live file has a
`language` prop yet. The library browser lists the keywords of the entries in the visible categories,
sorted; an entry is shown when it has **any** selected keyword (Q5); nothing selected shows all.

## Consequences

**Positive:** BSI's language and keywords work whatever namespace BSI uses; TALOS exports carry
exactly one, namespaced form; the library can be narrowed without fetching documents.
**Negative:** a BSI document re-exported from TALOS no longer has BSI's namespace on these props
(accepted, PO Q1); a keyword containing a comma cannot be represented (accepted, Q2); the generator
duplicates ~20 lines of the reading rule (pinned by a test); keywords and language of library files
are only as fresh as the bundled index (regenerate with `npm run gen:library-index`).

## Tests
TEST-DOCPROPS-01 (`tests/models/documentProps.test.ts`), TEST-DOCPROPS-02
(`tests/features/languageKeywords.test.tsx`), TEST-LIB-08 (`tests/tools/libraryDocumentMeta.test.ts`);
fixture `tests/data/bsi/kernel-labelled-excerpt.json`.

## References
- BSI "Stand der Technik Kernel" sample (2026-12-10, handed to the PO), live BSI library `main`.
- ADR-0012 (i18n), ADR-0039 (library index), ADR-0040 (export document), ADR-0044 (TALOS namespace).
