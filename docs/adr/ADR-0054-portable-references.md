# ADR-0054: Portable Cross-Artifact References (ticket #8)

- **Status:** Superseded by [ADR-0067](ADR-0067-reference-requirements-and-resolution.md), except §6 (Single System baseline)
- **Date:** 2026-12-14
- **Deciders:** Product owner (2026-11-16 Q8 "portable references: yes"; 2026-12-14: one shared
  helper finding documents by document-id, root uuid and title / path in the BSI library or local
  content, users may instead provide a URL, pick an existing artifact or upload it; Q1–Q5 "as
  recommended"), engineering (everything marked as an engineering choice)
- **Supersedes:** ADR-0053 §6 (Single System leaves `import-profile` as it is)
- **Amends:** ADR-0040 §1a (what "resolves" means for an SSP's `import-profile`), ADR-0032 §2 and
  ADR-0014/ADR-0024 (all references resolve through one resolver), ADR-0039 §2 (BSI profiles'
  imports now resolve)
- **Decision IDs:** ADR-0054 (references ADR-0014, ADR-0024, ADR-0032, ADR-0040, ADR-0043, ADR-0046,
  ADR-0053)

## Context

OSCAL documents reference each other through back-matter resources: a `document-id` and/or `rlinks`.
TALOS matched only its own form, a resource whose document-id is the target's *workspace record
uuid* — meaningless outside one workspace. BSI's own profiles reference their catalogs by the
catalog's real document-id plus a relative rlink (`../../../Kernel/…-catalog.json`), so adopted BSI
profiles showed every import unresolved. BSI also gives a profile and its resolved catalog the same
document-id (ADR-0043 §1).

## Decision

### 1. One resolver for every reference (`src/data/referenceResolution.ts`)
Profile imports, an SSP's `import-profile`, component-definition imports and
`control-implementation.source` all resolve through `resolveReference`. It reads what the reference
says — document-ids, uuids, links, resource title, media-type hints — and matches typed candidates
tier by tier, the first tier with a match deciding:

1. **document-id** (identifier only, ADR-0046 §1);
2. **root uuid** — record uuid, document uuid or source uuids (ADR-0043); also covers TALOS's older
   form (record uuid stored as a document-id);
3. **path** — a link's library path (a relative rlink resolved against the referring document's
   library path; a BSI raw URL mapped back) equals the candidate's, else the file name matches
   (library file name or TALOS export name);
4. **title** — the resource title (weakest).

The workspace is searched first, then the bundled BSI library index (offline; no uuid tier, the
index records none). An rlink media-type narrows a tie between types (profile vs. resolved catalog).
**Exactly one match resolves; several are `ambiguous`** and listed for the user (PO Q3). Nothing
matched but an absolute URL → `external` (recorded, not fetched). *(engineering: tier order,
media-type narrowing, file-name fallback)*

### 2. "Resolve reference" dialog
Wherever a reference is unresolved, library-only or ambiguous — profile imports (read page and
editor), SSP `import-profile` (read page and editor), component-definition imports (editor) — a
"Resolve…" button opens one dialog that shows what the reference names and offers:
- the BSI library match → **Adopt** (normal adopt flow, needs network or cache);
- the ambiguous candidates → choose one (each shown with type, version and last-modified, so stored
  versions of one document can be told apart — PO 2026-12-14);
- **pick** an existing document of an allowed type;
- **upload** a file;
- **load a URL**: fetched and imported like an upload (PO Q1); if it cannot be downloaded, the URL is
  recorded as the reference's link instead.
Upload, URL and adopt go through the identity import (ADR-0043), so nothing is added twice.

> **Follow-up 2026-12-14 (PO: "put the new resolver into controls and component-defs"):** an
> unresolved `control-implementation.source` in the component-definition editor offers the same
> dialog (the source picker stays for choosing a source); the editor's older inline import
> resolver (T-105) is replaced by the dialog. The dialog gained two guards the old pickers had:
> `exclude` keeps documents out of the choices (the referring document itself, import cycles —
> component-definitions and profiles), and `admit` is the last check before binding (cycle, the
> ADR-0040 compliance gate of that input — profile imports, SSP baseline, control source,
> component import); a refused choice shows the reason and binds nothing, also for a loaded URL
> (never recorded as a link then). A bare-uuid source (T-142's older form) is bound as a new
> resource, not kept as a link.

### 3. A choice is remembered in the reference (PO Q2)
The chosen target's document-ids are added to the reference's back-matter resource, its links and
title kept; a reference without a resource (direct uuid, path, URL) gets one, a link it named becomes
its rlink. On a read page the document is saved with a new `last-modified`; in an editor the draft
changes and is saved with it. The reference then resolves inside and outside TALOS.

### 4. Exports are portable (PO Q4)
At export time only (stored documents unchanged; single and bulk downloads), a resource whose
scheme-less document-id names a workspace document is rewritten to that document's own
document-ids (else its root uuid) plus, if it has no link yet, a link: the BSI raw URL for library
documents, the TALOS export file name otherwise. The rewrite happens before validation, so what is
checked is what is downloaded (ADR-0040 §5). Ids with a scheme are left alone.

### 5. SSP `import-profile` rule (amends ADR-0040 §1a)
`resolveSspImportProfile` now returns `workspace`, `library`, `ambiguous`, `external`, `empty` or
`unresolved`. Only `workspace` and `external` satisfy the rule; a library-only or ambiguous baseline
stays an error until the user adopts or chooses (engineering, conservative: an SSP should name a
profile the workspace can resolve).

> **Amended 2026-12-14 (PO, as recommended):** that was stricter than the `external` case, which a
> library reference identifies far better. Now:
> - `library` → warning `import-profile-library` (names the entry; Resolve… offers Adopt);
> - `ambiguous` by **document-id or uuid** → warning `import-profile-ambiguous` (versions of one
>   document; only the version is open — Resolve… lets the user choose);
> - `ambiguous` by **path or title** → error `import-profile-ambiguous` (possibly different documents);
> - `empty`, `unresolved` → errors as before.
> Warnings are listed but never fail compliance or block a gate (ADR-0040).

### 6. Single System gets a baseline (PO Q5; supersedes ADR-0053 §6)
A picked profile is imported as it is. A picked catalog gets **one shared include-all profile per
catalog** ("<catalog> — all controls", correlation key `catalog:<record uuid>`), created and
re-found like the BSI-style profiles (ADR-0053 §1). Generated Single System SSPs are now compliant.

### 7. Observability *(engineering)*
`Reference target imported` (`info`, `[ADR-0054, ADR-0043, ADR-0046]`, context `{from, type,
outcome, uuid}`) for uploads and URLs; adopt keeps its own logs. Resolution is linear in candidates
× facts per reference; library candidates are the ~25 bundled index entries.

## Consequences

**Positive:** adopted BSI profiles resolve against adopted BSI catalogs without user action;
exported documents resolve in other tools and in another TALOS workspace; every unresolved reference
has one place to fix it.

**Negative:** two stored versions of the same document (kept both) now make references to it
ambiguous until the user chooses. A TALOS export file name in a link changes when the target's title
changes (it still resolves by document-id). rlink hashes (BSI writes MD5) are not checked.

## Tests

TEST-REF-01 (resolver, real BSI shapes and index), TEST-REF-02 (portable export, binding),
TEST-REF-03 (all callers), TEST-REF-04 (dialog), TEST-REF-05 (read pages bind and save), TEST-REF-06
(E2E), TEST-BOOTSTRAP-11 (Single System baseline). Mutation check (2026-12-14): ignoring ambiguity,
dropping the document-id tier, ignoring media-type hints, letting a relative link escape the library
root, or rewriting publisher ids on export each fails 1–13 tests.
