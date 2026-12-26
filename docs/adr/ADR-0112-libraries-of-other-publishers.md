# ADR-0112: The Library Has Documents of Other Publishers

- **Status:** Approved
- **Date:** 2026-12-26
- **Deciders:** Product owner (feedback of users, F5b; answers Q3–Q5 "as recommended", CIS on request), engineering (marked)
- **Amends:** ADR-0005 and ADR-0039 (one library), ADR-0007 (how a version may be written), ADR-0008 (what the viewer opens), ADR-0043 (what a record remembers), ADR-0061 (when
  BSI's rules apply), ADR-0065 (filters, order)
- **Decision IDs:** ADR-0112 (references ADR-0067, ADR-0074)

## Context

Who works with NIST or for an Australian agency had to find, load and connect the files by hand. And NIST's files did not work: TALOS refused five catalogs that write their version
as "v1.2.3", and an uploaded baseline did not find its catalog, as it names NIST's file name and TALOS knew only its own.

## Decision

### 1. Which sources (PO)
All checked on 2026-12-26 with TALOS's own import and compliance check:

| Source | License | Result |
|---|---|---|
| NIST: SP 800-53 Rev. 5 with four baselines, CSF 2.0, SP 800-171, 800-172, 800-218, AI RMF | CC0-1.0 | **in** |
| ASD: Information security manual (ISM) with five profiles | CC-BY-4.0 | **in** |
| CIS Controls (`CISecurity/CISControls_OSCAL`) | CC-BY-NC-ND-4.0, and terms that forbid derived works | **out**: only XML, OSCAL 1.0, version 8 instead of 8.1, archived; moved to Bitbucket |
| FedRAMP | not checked | open |

Superseded documents (SP 800-53 Rev. 4) and resolved forms of the baselines are left out. A source is added by hand in `tools/otherLibraries.mjs`; it has to be official, free to use and JSON.

### 2. In the library
- It is called "Library" (PO). A filter "Published by" has BSI selected at the start; a search says how many more matches other publishers have.
- Source and license stand above the list, for the publishers it shows. Both licenses that ask for attribution get it.
- *(engineering)* An index of its own, `library-others.json`, written by `npm run gen:other-libraries`. Paths start with `nist/` or `ism/`, so they are unique and relative links
  between files still work. `libraryRawUrl` and `libraryPathOfUrl` translate. All of it is on raw.githubusercontent.com: the CSP stays as it is.
- *(engineering)* These entries have no rank: it compares only within one library (ADR-0065 §3).
- *(engineering)* BSI's viewer opens them too (tried with CSF and ISM), BSI's rules are not applied to them.

### 3. The same files by hand (PO)
- "v1.2.3" is read as 1.2.3 (ADR-0007). An export writes it without the "v".
- A record remembers the name of the uploaded file (`identity.fileName`), and references find it by that name. It stays when an update has none.

## Consequences

**Positive:** a NIST baseline and its catalog are two clicks. **Negative:** two more sources can move their files; the weekly check looks at them too. Documents without a document-id,
as all of these, are recognized by their path and uuid only.

## Tests
TEST-LIB-10/13/14, TEST-LIB-E2E-15. Mutation check with ADR-0113 (2026-12-26): 11 mutations, all caught; one only after a test was added.
