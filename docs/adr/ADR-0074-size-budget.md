# ADR-0074: Size Budget of the First Load

- **Status:** Approved
  — amended by ADR-0093 (texts of the FAQ in files of their own)
- **Date:** 2026-12-22
- **Deciders:** Product owner (budget, image limit, WebP with the originals kept), engineering (marked)
- **Amends:** ADR-0012 (texts loaded per language), ADR-0029 (hero images), ADR-0048 (a CI check)
- **Decision IDs:** ADR-0074 (references ADR-0002, ADR-0004, ADR-0012, ADR-0029, ADR-0034, ADR-0048)

## Context

The budget of 250 KB (gzip) for the app shell was an initial target without a stated reason, and nothing enforced it.
At v0.29.0 the shell was at 243 KB: 44 KB were the texts of both languages, about 35 KB pages a visitor may never open.
The landing page also loaded a background image of 7 MB, which no budget covered.

## Decision

1. **Limits (PO):** app shell **250 KB** gzip, each image **400 KB**. `npm run check:size` measures a build, CI fails if
   one is exceeded. The shell is the entry script, what it loads statically and the larger language file.
2. **One language at a time.** The texts of the active language are loaded before the first render. After a switch the old
   language stays until the new texts are there; if they cannot be loaded, it stays and a message says so. If the
   preferred language cannot be loaded at the start, the other one is used.
3. **Every page but the landing page is loaded on demand** *(engineering)*. If its file is gone (offline, or a new
   release while the app was open), a message with a reload button appears instead of a blank app. While a page loads, the
   previous one disappears at once: the router's default keeps it clickable, and a click on a tab there cancelled the
   navigation.
4. **Images are shipped as WebP**, 1920 px wide; the originals stay in `resources/` (PO), which is not part of the build.

## Consequences

**Positive:** shell 243 → 135 KB, landing image 7.0 MB → 344 KB.
**Negative:** the first visit of a page takes one more request. English is no fallback any more when only German is
loaded: both files must have the same keys (TEST-I18N-01).

A follow-up reviews the limits against the new size and what else can be made smaller (PO, 2026-12-22; `todo.md`).

## Tests
TEST-SIZE-01 (languages), TEST-SIZE-02 (page that cannot be loaded), TEST-SIZE-03 (size check), TEST-SIZE-04 (E2E),
TEST-CI-01.
