# ADR-0067: References Between Documents — Requirements and Resolution

- **Status:** Approved
- **Date:** 2026-12-22
- **Deciders:** Product owner (2026-12-22: one rule for the imports of every model, as for the SSP's profile,
  in one ADR with the resolution; earlier decisions of 2026-11-16, 2026-12-14 and 2026-12-21 carried over),
  engineering (marked)
- **Supersedes:** ADR-0054 (except §6, the baseline of Single System), ADR-0064
- **Amends:** ADR-0040 §1a item 2 (the import rule now covers every model)
- **Decision IDs:** ADR-0067 (references ADR-0013, ADR-0040, ADR-0043, ADR-0046, ADR-0063)

## Context

OSCAL documents build on each other: a profile on catalogs, an SSP on a profile, a plan on an SSP. TALOS had
one way to *find* the document a reference names, spread over two ADRs, but only the SSP's profile was
*required* to be found. A plan whose SSP was gone still counted as compliant and could be recorded against.

## Decision

### 1. Finding the document (`src/data/referenceResolution.ts`)
Every reference resolves through `resolveReference`; no feature matches references itself. The first step
with a match decides, over the workspace first and then over the BSI library index:
1. **choice** — the record the user picked earlier (§4);
2. **document-id** (identifier only, ADR-0046);
3. **root uuid** *(engineering: also TALOS's own older form)*;
4. **path** — the library path a link points to;
5. **file name** — of any link, `attachment:` links included;
6. **title** — for library entries BSI's official title or the one derived from the file name.

An rlink media-type narrows a tie between types. One match resolves, several are ambiguous, never guessed.
Nothing matched but an absolute URL is **external**: recorded, not fetched.

### 2. Open references and "Resolve…"
Not found, ambiguous, empty and library-only references are open. They stay as written and are derived from the
document (`src/data/artifactReferences.ts`, the one list of where each model keeps its references), so the list
is never stale. Every read page and every editor offers "Resolve…": the candidates, every fitting document of
the workspace and the BSI library with search, an upload, or a URL. In an editor the draft changes, on a read
page the stored document. The compliance gate of that input and the cycle checks apply before binding.

### 3. What is required (PO 2026-12-22)
The same for every import of every model: profile imports, component-definition imports, control sources, the
SSP's profile, the plan's SSP, the results' plan, the POA&M's SSP.

| The reference | Finding | Blocks as a workflow input |
|---|---|---|
| names one stored document | none | no |
| is an absolute URL nothing matches | none | no |
| names a document only the BSI library has | warning | no |
| matches several versions or forms of one document | warning | no |
| matches documents that may be different ones | error | yes |
| is empty, or names nothing TALOS can find | error | yes |

*(engineering)* "One document" means the matches share a document-id: BSI's profile and its resolved catalog
do. A POA&M's link to its results is no OSCAL import, and nothing is built
on a mapping collection (ADR-0071 §3): an open one is a warning. Drafts can always be downloaded
(ADR-0040 §5).

### 4. A choice sticks
The chosen document's ids are added to the reference's back-matter resource, links and title kept, together with
the chosen record (TALOS prop `resolved-record`), which settles what shared document-ids leave open. A reference
without a resource gets one.

### 5. Links between assessment documents need an id *(engineering)*
Results → plan and POA&M → results resolve automatically only by choice, document-id or uuid: two runs often
share a title. A path, file name or title match is a suggestion the user confirms; until then the reference
counts as not found.

### 6. Exports are portable (PO)
At export only, a resource that names a workspace document by TALOS's internal id gets that document's own ids
and a link (BSI raw URL, else the TALOS file name); `resolved-record` is dropped. What is validated is what is
downloaded.

### 7. One read of the workspace per change *(engineering)*
Checking a list reads the referenced documents once (`src/data/workspaceDocuments.ts`), not once per row; every
write in the tab invalidates it, a change in another tab is seen after five seconds.

## Consequences

**Positive:** a broken chain is visible where it breaks, and nothing is built on it.
**Negative:** deleting a document makes those that build on it non-compliant until the reference is resolved. A
profile uploaded before its catalog is blocked until the catalog is there. Two of BSI's six
component-definitions name a source TALOS cannot find (GA-Lotse, Lieferkettensicherheit, @ `6d4a2b8`): they
stay readable, but their components can be imported only after "Resolve…". A title is weak evidence.

## Tests
TEST-REF-12 (the rule for every model, one read per change), TEST-TALOSRULE-01/02, TEST-REF-01 to -11
(resolution, picker, pages, editors, export, E2E).
