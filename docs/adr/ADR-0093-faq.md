# ADR-0093: Frequently Asked Questions, and Hints where They Come Up

- **Status:** Approved
- **Date:** 2026-12-23
- **Deciders:** Product owner (a page with search and categories that can grow; security of the companion as a question; hints where they
  make sense, not everywhere), engineering (marked)
- **Amends:** ADR-0011 (icon), ADR-0013 (search of the app), ADR-0074 (texts of a page in files of their own)
- **Decision IDs:** ADR-0093 (references ADR-0012, ADR-0047, ADR-0083, ADR-0085)

## Decision

1. **A page `#/faq`** with the questions by category; the categories "describe systems" and "assess and improve" are the steps of the
   workflow. It is reached from the top bar, beside the settings: help is no step of the workflow *(engineering)*.
2. **One answer is open at a time and is part of the address** (`?question=<id>`) *(engineering)*, so a hint, a mail or a ticket can lead to
   it. Ids are therefore never renamed.
3. **Search:** every word has to be in question, answer or further words (`<id>.words`, for words people use and TALOS does not, such as
   "DSGVO"). Accents, ß and capitals do not matter. Questions that have all words themselves come first.
4. **To grow** *(engineering)*: `src/features/faq/entries.ts` has category, order and links; `src/locales/faq.{de,en}.json` the texts. They are
   loaded with the page, so more questions do not slow the start. They may use the terms of ADR-0083 and follow ADR-0085.
5. **Hints** (`<FaqHint>`) are the question itself as a link. Only where people hesitate or something can go wrong, at most six; a test
   counts them. Now: homepage of an empty workspace (where is my data), saving the environment (when can it be lost), download as a draft
   (why not compliant; in a new tab, as there may be unsaved text), download of the companion (is it safe), sharing (what do the
   providers learn).
6. **The search in the sidebar** finds questions too: at most three, below the documents. The texts load with the first search.
7. **Answers say what TALOS cannot do** as well, above all about security. They are short; details stay in the documents.

## Consequences

**Positive:** answers at the moment of doubt; one place to add to.
**Negative:** answers can become wrong when TALOS changes. Whoever changes behaviour searches the FAQ for it (conventions).

## Tests
TEST-FAQ-01 (texts of every question, plain German, links, search, page, number of hints), TEST-FAQ-E2E-01, TEST-SEARCH-03 (sidebar).
