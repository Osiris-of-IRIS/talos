# ADR-0043: Artifact Identity and Versioning — One Entry per OSCAL Document (ticket #5)

- **Status:** Approved
  — amended by ADR-0112 (name of the uploaded file)
- **Date:** 2026-12-06
- **Deciders:** Product owner (ticket #5 scope: identify by `metadata.document-ids` with uuid and
  library-path fallback; same version → keep and say "already loaded"; other version → offer update
  in place keeping the TALOS id, keep the previous version only on request; TALOS adds a stable
  document-id; same rule for profiles and component-definitions; TALOS namespace
  `https://osiris-of-iris.github.io/talos/ns`, decided for #6 on 2026-11-18), lead engineer
  (default = update in place; conflicts fail safe; existing duplicates are not migrated silently),
  engineering (everything below marked as an engineering choice)
- **Decided by:** product owner (scope of #5, namespace), engineering (matching rules, version
  definition, document-id scheme, SSPs, UI, observability)
- **Amends:** ADR-0005 (adopt: still a new record with a fresh uuid, but once per document),
  ADR-0004 / technical design §5 (upload: a uuid collision with the *same* document is no longer
  imported as a copy)
- **Decision IDs:** ADR-0043 (references ADR-0003, ADR-0004, ADR-0005, ADR-0012, ADR-0039, ADR-0040)

> **Amended by ADR-0046 (2026-12-13):** document-ids are compared by identifier only (scheme
> ignored); TALOS writes `https://www.ietf.org/rfc/rfc9562` ids, which veto like any publisher id —
> only ids in the old TALOS scheme of §5 never veto; "keep both" inherits all ids of the matched record.

> **Amended by ADR-0062 (2026-12-21)**, §3 and §5: new documents get a document-id of their own, and exports carry a new root uuid per version.

## Context

`todo.md` #5: library adopt (`adoptLibraryArtifact`) and upload (`createArtifactStore`) assigned a
fresh uuid on every load, so loading Grundschutz++ twice gave two catalogs, and a profile or SSP
built on the first one was not connected to the second. OSCAL already defines what makes two files
"the same document": `metadata.document-ids` "stays the same across revisions of a document",
while `uuid` should change with each revision and `version` / `last-modified` identify the revision.

What BSI's live `main` carries (checked 2026-12-06): every adoptable file has one document-id with
scheme `https://www.ietf.org/rfc/rfc9562`; **the Grundschutz++ resolved catalog and the
Grundschutz++ profile carry the same document-id** (`ebe77c16-…`); `version` is a timestamp
(`2026-11-19T08:31:48.012242+00:00`), `last-modified` has nanoseconds; the document uuid changes
between upstream versions (the excerpt at c3f3785 and today's file differ).

## Decision

### 1. Identity (engineering choice, within the PO scope)
Identity is compared **per artifact type** (each type is its own store) — otherwise BSI's catalog
and profile would be one document. Two documents are the same document at the first tier that
matches (`src/models/artifactIdentity.ts`, `sameDocument` / `matchIdentity`):

1. **document-id** — they share at least one `metadata.document-ids` entry. Key = scheme (trimmed;
   absent = `''`, which is *not* equal to any scheme) + identifier (trimmed; uuid-shaped identifiers
   lower-cased). With several document-ids, **any** shared one is a match.
2. **uuid** — the incoming document's uuid equals a stored record's uuid, its document's uuid, or a
   uuid the record was loaded from (`identity.sourceUuids`, see §4).
3. **library path** — both come from the same BSI library path (adopt only; `identity.libraryPath`).

**Publisher document-ids are authoritative:** when both sides carry document-ids other than
TALOS's and tier 1 found none shared, tiers 2 and 3 do not match (the publisher says these are
different documents, even if a uuid clashes). TALOS document-ids never veto.

### 2. Version (engineering choice)
**Same version = equal `metadata.version` (trimmed) and the same `metadata.last-modified` instant**
(compared exactly and engine-independently: whole seconds parsed without the fraction, plus the
fraction digits — BSI writes nanoseconds, which `Date.parse` would round or, depending on the
engine, reject; different offsets for the same instant are equal; text comparison if unparseable).

- Why metadata, not a content hash: it is OSCAL's own definition of a revision (`last-modified`
  must change on every change); it is robust to what TALOS does on export (oscal-version normalized,
  empty arrays dropped, `$schema` added) and on adopt (new uuid) — a hash of either form would call
  an unchanged re-import "another version"; and it costs nothing on 5 MB catalogs.
- `version` alone is not enough (BSI and hand-edited files keep `1.0.0` across edits);
  `last-modified` alone is not enough (two branches can share a timestamp but not a version label).
- Consequence: a file edited without touching `last-modified`/`version` counts as the same version
  and is reported "already loaded" (nothing written). That is a malformed revision by OSCAL's rules.

### 3. Decision and outcomes
`decideIdentity` → `importWithIdentity` (`src/data/identityImport.ts`), shared by upload and adopt:

| Situation | Outcome | Writes |
|---|---|---|
| no match | `new` | new record |
| a match with the same version (also if other matches exist) | `already-loaded` | nothing; localized info toast |
| exactly one match, another version | dialog → `updated` / `kept-both` / `cancelled` | update in place / new record / nothing |
| several matches, none the same version | dialog → `kept-both` / `conflict` | new record / nothing |

- **Update in place** (default, recommended, focused button): the record keeps its uuid, origin and
  `createdAt`; its content becomes the incoming document **with `uuid` set to the record uuid** (TALOS
  keeps record uuid = document uuid; references point at it, ADR-0024/0032), document-ids = incoming ∪
  stored (identity never shrinks), the incoming uuid joins `identity.sourceUuids`. Profiles, SSPs and
  component-definitions that reference the record keep resolving — to the new content (controls
  removed upstream then show as unresolved where used; that is the point of updating).
  *Amended by ADR-0055: the dialog previews the changes, and removed controls show as "no longer a
  requirement".*
- **Keep both:** a new record next to the old one (same identity, different version). Titles are
  not changed; list rows show a badge with each entry's version and the other entries (§6).
- **Conflict** (fail safe): TALOS cannot tell which record to update, so it never updates. The
  dialog lists the matching records (title, version, last-modified) and offers only "add as a
  separate entry" or cancel; cancel → `conflict`, nothing written, a warning toast. To update one,
  the user deletes the others and loads again.
- **The incoming file is older** than the matched record: the dialog says so; the default stays
  "update" (the user may be rolling back on purpose).
- **No resolver** (programmatic callers): cancel — TALOS never overwrites without being asked.
- Leaving the page while the dialog is open cancels.
- The ADR-0007 OSCAL-version warning and the ADR-0040 post-import compliance check concern what was
  imported: they are shown only when a record was written (`new`, `updated`, `kept-both`), never
  for "already loaded" or a cancelled/conflicting import (found in the manual run: adopting a 1.1.3
  BSI catalog again said "Imported as OSCAL 1.1.3" although nothing was imported).

### 4. Stored identity facts (engineering choice)
`StoredArtifact.identity?: { sourceUuids?, libraryPath? }` — IndexedDB only, never exported, no
`DB_VERSION` bump (optional field). Needed because adopt gives the record a fresh uuid (ADR-0005)
and an update in place keeps the old one, so the uuid a document arrived with is otherwise lost.
New uploads keep the document uuid as the record uuid unless another document holds it (then a
fresh one, as before); adopts always get a fresh one (unchanged).

### 5. TALOS document-id (engineering choice under the PO namespace)
Scheme **`https://osiris-of-iris.github.io/talos/ns/document-id`** (a URI under the PO's TALOS
namespace, valid for the OSCAL `URIDatatype`); identifier = a UUID:

- **created in TALOS** (blank factories → profile/component-definition/SSP editors, both assistants,
  bootstrap): the artifact's own uuid at creation;
- **uploaded or adopted without any document-id:** the uuid the document arrived with (for "keep
  both" next to a document that already has a TALOS id: that id, so both stay one document).

Added to `metadata.document-ids` only when the document has none; `last-modified` is **not**
bumped (the identity annotation is not a new revision — bumping it would make every re-import
"another version"). Exports stay schema-valid (TEST-IDENT-02, TEST-SCHEMA-02 fixtures) and carry the
id, so a TALOS export re-imports as the same document, also when another tool re-issued its uuid.
Records stored before ADR-0043 get no id retroactively (no silent migration).

### 6. Existing duplicates (lead guidance; engineering choice of surfacing)
Not merged, not deleted. Every list page (catalogs, profiles, component-definitions, SSPs) shows
`⧉ version X — same document as "T" (version Y)` on each record that has a twin (transitive
grouping with the same `sameDocument` rule). Loading the document again: same version → "already
loaded"; otherwise these duplicates are a conflict (§3), which tells the user to delete the extra
entries.

### 7. Scope (engineering choice)
Catalogs, profiles, component-definitions **and SSPs**: all four upload paths share
`createArtifactStore`, the rule is type-independent, and an SSP uploaded twice is as much a
duplicate as a catalog. Excluding SSPs would need a special case for no benefit. The bootstrap
assistant's own SSP matching (bootstrap-source prop, ADR-0026) is unchanged; its SSPs now also get
a TALOS document-id from the blank factory. There is no bulk/zip *upload* in TALOS (ADR-0027 is
download only); when one is added it must call `importWithIdentity` per entry. The library cache
(ADR-0005/0039) is untouched: adopt still loads through it and re-parses the cached document.

### 8. For #8 portable references
`src/models/artifactIdentity.ts` exports `sameDocument(a, b)`, `documentIdKey(d)`,
`incomingIdentity` / `storedIdentity` and `TALOS_DOCUMENT_ID_SCHEME`, so the resolver can find a
workspace record by a back-matter resource's document-ids with the same rule. Not implemented here.

### 9. Observability
One structured record per import/adopt: `info` (`warn` for a conflict) `Artifact identity decision`,
`decision_ids: ["ADR-0043"]`, context `source` (upload | library), `type`, `decision` (new |
same-version | other-version | conflict), `tier`, `outcome`, `matches`, resulting `uuid`,
`libraryPath`. Metric `getIdentityImportStats()`: counts by outcome (new, already-loaded, updated,
kept-both, conflict, cancelled) and by source — low-cardinality labels only. Watch after deploy: a
high `conflict` share (users with many pre-ADR-0043 duplicates) or `cancelled` share (dialog
unclear).

## Alternatives considered
- **Content hash as "version":** see §2 — export normalization and adopt's new uuid make it unstable.
- **Match by title:** BSI's catalog and profile share a title too; user documents share titles
  freely ("different documents, same title" fixture). Rejected.
- **Pick a record in a conflict** (radio list → update the chosen one): more power, more ways to
  overwrite the wrong document. Deferred; delete-then-reload covers it.
- **Migrate existing duplicates** (merge into one record, rewrite references): touches user data
  silently and needs a reference-rewrite step TALOS does not have. Rejected per lead guidance.
- **Derive the adopt TALOS id from the library path (UUIDv5):** stable across upstream versions and
  workspaces, but every adoptable BSI file already has a publisher document-id, so it would only add
  a hashing dependency for a case that does not occur today. Library path is kept as tier 3 instead.

## Consequences
**Positive:** loading is idempotent on both entry points; a new upstream version updates the
catalog that everything already points at; identity survives export/re-import; duplicates are
visible; one rule, one module, reusable by #8.

**Negative:** an update in place replaces the whole content — edits made in TALOS to that record
(profiles, SSPs, component-definitions are editable) are replaced by the file's content (the dialog
names both versions and warns when the file is older; "keep both" keeps them). A document edited
without a new `last-modified` is treated as unchanged. The uuid stored in an updated document is
the TALOS record uuid, not the file's (OSCAL allows any uuid; references depend on it).

## References
- ADR-0003 (model; `document-ids`), ADR-0004 (persistence), ADR-0005 / ADR-0039 (library, cache),
  ADR-0012 (locale files), ADR-0024 / ADR-0032 (back-matter references by document-id), ADR-0040
  (post-import compliance check, schema validity of the added id).
- Implementation: `src/models/artifactIdentity.ts`, `src/data/identityImport.ts`,
  `src/data/artifactRepository.ts` (`replaceContent`), `src/data/db.ts` (`identity`),
  `src/data/libraryLoader.ts` (`adoptLibraryArtifact`), `src/features/shared/createArtifactStore.ts`,
  `src/features/shared/identity/`, `src/shared/identityMessages.ts`, blank factories in
  `src/features/{profiles,componentDefinitions,ssps}/blank.ts`.
- Tests: TEST-IDENT-01 (`tests/models/artifactIdentity.test.ts`, golden
  `tests/data/identity/scenarios.json`), TEST-IDENT-02 (`tests/data/identityImport.test.ts`),
  TEST-IDENT-03 (`tests/features/artifactIdentityUi.test.tsx`), TEST-IDENT-04
  (`tests/e2e/artifactIdentity.spec.ts`).
