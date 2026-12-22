# ADR-0046: Document-ids Matched by Identifier, RFC 9562 TALOS Ids, "Newer Version Published"

- **Status:** Approved
- **Date:** 2026-12-13
- **Deciders:** Product owner (backlog "Keep the document-id when adopting, and detect new versions";
  answers of 2026-12-13: no source link, scheme-free matching accepted, TALOS ids veto, no migration,
  bundled index only, identity line on detail pages), engineering (everything marked as such)
- **Decided by:** product owner (§1–§5 scope and rules), engineering (pairing order, states, UI placement)
- **Amends:** ADR-0043 §1 (document-id key, veto rule), §3 (keep both: inherited ids), §5 (TALOS
  scheme); ADR-0039 / ADR-0045 (index entries gain three fields)
- **Decision IDs:** ADR-0046 (references ADR-0005, ADR-0012, ADR-0039, ADR-0043, ADR-0045)

> **Amended by ADR-0062 (2026-12-21)**, §2: the document-id of a new document is no longer its uuid.

## Context

The backlog asked to keep a library document's document-id when adopting it, to match document-ids
by identifier whatever the scheme, to let TALOS use the RFC 9562 scheme BSI uses for new content, and
to tell the user when a newer version of an adopted catalog/profile is published.

Adopt already kept the publisher's document-ids since ADR-0043 (only the uuid is fresh), so nothing
is added on adopt (PO: no `metadata.links` source link — adopted documents stay as BSI ships them).
All 23 BSI files with a document-id use `https://www.ietf.org/rfc/rfc9562` (checked @ 685defc; the
Mindeststandard-TLS draft has none). ADR-0043 compared scheme *and* identifier and told TALOS's own
ids apart by their scheme; the back-matter resolver already compared identifiers only. The library
index had no version, date or document-id per entry.

## Decision

### 1. Document-ids are compared by identifier only (PO)
`documentIdKey` = the identifier, trimmed, uuid-shaped ones lower-cased; the scheme (or its absence)
is ignored. Two different publishers using the same identifier are then the same document — within
one artifact type only (accepted, PO Q3). `mergeDocumentIds` drops a second id with the same
identifier. Golden scenarios: "other scheme", "no scheme on one side".

### 2. TALOS writes RFC 9562 ids; they veto like any other (PO)
`TALOS_DOCUMENT_ID_SCHEME` = `https://www.ietf.org/rfc/rfc9562`; the identifier stays the artifact
uuid (ADR-0043 §5). As new TALOS ids can no longer be told apart, **every document-id vetoes** the
uuid/path fallback when both sides have ids and none is shared — except ids in the legacy scheme
`https://osiris-of-iris.github.io/talos/ns/document-id` (`LEGACY_TALOS_DOCUMENT_ID_SCHEME`), which
stay as they are (no migration, PO Q5) and still never veto. Accepted edge case (PO Q4): a tool that
replaces TALOS's id but keeps the uuid is no longer recognized as the same document. **Keep both**
next to a record now inherits all of that record's document-ids (not only TALOS-scheme ones) when
the file has none.

### 3. Library index: document-ids, version, last-modified
`documentMetaFromOscal` also records `documentIds` (identifiers, trimmed, de-duplicated; the scheme
is dropped because matching ignores it), `version` and `lastModified`. Index regenerated from the
same BSI commit 685defc (only these fields changed).

### 4. Newer-version detection (PO: bundled index only)
`src/models/publishedVersion.ts` `publishedVersionOf(type, record, entries)` pairs a catalog,
profile or component-definition with a library entry **of the same type** by the ADR-0043 rule
(`sameDocument`): a shared document-id identifier wins over the recorded library path; differing ids
on both sides veto the path *(engineering)*. States *(engineering)*: `current` (same version, ADR-0043
§2), `newer` (the entry's `last-modified` is later — the only state shown), `older` (the copy is
newer than the bundled index), `differs` (not comparable). No network request: "published" is as
fresh as the last index regeneration (PO Q6).

### 5. UI
- Catalog, profile and component-definition **list rows**: `⬆ newer version published (date)`, version
  in the tooltip.
- Profile and component-definition **detail pages**: a note with **"Update from the library"**, which
  runs the normal adopt (`useLibraryAdopt`, extracted from the library page; ADR-0043 dialog: update
  in place by default / keep both / cancel) and reloads the record.
- **Library browser**: an entry with a workspace copy says "✓ in your workspace", or "⬆ newer than
  your copy" when every copy is older.
- **Identity line** (ADR-0043 follow-up, PO Q7) on profile, component-definition and SSP detail
  pages: document-id identifiers (schemes in the tooltip), version, last-modified date. **Amended by ADR-0078:** the
  line has version, last change and origin; document-ids are in the Metadata tab.
- Dates via `formatVersionDate`: UTC calendar date in the UI language; BSI's nanosecond fraction is
  dropped before parsing *(engineering)*. All text from the de/en locale files (ADR-0012).

## Consequences
**Positive:** BSI and TALOS ids are one kind; identity survives scheme differences between tools;
users see when BSI published a newer version and update with the existing, reviewed dialog.
**Negative:** the check is only as fresh as the bundled index (regenerate + deploy to refresh); a
copy changed by a tool that dropped TALOS's id but kept the uuid is a new document; catalogs have no
detail page, so their update path is the library browser (the badge says so).

## Tests
TEST-IDENT-01/02 (updated: scheme-free key, veto, legacy scheme, keep-both inheritance, new golden
scenarios), TEST-LIB-08 (index fields), TEST-PUBVER-01 (`tests/models/publishedVersion.test.ts`),
TEST-PUBVER-02 (`tests/features/publishedVersionUi.test.tsx`).
