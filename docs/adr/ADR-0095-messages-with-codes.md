# ADR-0095: Messages Have Codes, the Language Files Have the Words

- **Status:** Approved
- **Date:** 2026-12-24
- **Deciders:** Product owner (whole sweep in one go; texts inside documents later), engineering (how)
- **Amends:** ADR-0012 (no hard-coded text, now guarded), ADR-0026, ADR-0053, ADR-0056 (warnings of the bootstrap)
- **Decision IDs:** ADR-0095 (references ADR-0007, ADR-0039, ADR-0083, ADR-0085)

## Context

Warnings of the bootstrap and errors of files, CSV, library and document types were English sentences, written where they arise. German users
saw them in toasts, and the rules for plain language (ADR-0085) did not cover them.

## Decision *(engineering)*

1. **A code with parameters:** the layers without texts return an `AppMessage` or throw a `UserError` (`src/models/appMessage.ts`). The
   text is `message_<code>` in both language files. `UserError.message` stays English, for logs and programs.
2. **One place for the words:** `src/shared/messages.ts`. `errorMessage` gives a whole sentence for any error; `errorDetail` fits into a
   text that already says what failed. Versions (ADR-0007) and the library (ADR-0039) keep their own structures and are worded there too.
3. **An unexpected error** stands as technical detail inside a sentence, as nobody can translate it.
4. **Guards** (TEST-MSG-02): no words in JSX or in a toast, and no `error.message` on a page.
5. **Stays English:** logs, and what AI clients and tools get (ADR-0092). Texts TALOS writes *into* documents ("Remediation: …") belong to
   the language of the document (ADR-0045) and are a ticket of their own (PO).

## Consequences

**Positive:** every message is in the user's language and follows ADR-0085; tests ask for codes instead of wording.
**Negative:** a new message needs a code and two texts. Details from tools and browsers stay English inside the sentence.

## Tests
TEST-MSG-01 (codes, texts, every kind of error), TEST-MSG-02 (guard), the tests of the bootstrap generators (warnings).
