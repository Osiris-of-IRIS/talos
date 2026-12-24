# ADR-0085: Plain Language — the Rules of the KERN UX Standard

- **Status:** Approved
- **Date:** 2026-12-23
- **Deciders:** Product owner (KERN as the source, people without a gender, English only in spirit), engineering (marked)
- **Amends:** ADR-0012 (language files), ADR-0083 (its guards get a neighbour)
- **Decision IDs:** ADR-0085 (references ADR-0012, ADR-0052, ADR-0066, ADR-0083)

## Context

ADR-0083 made TALOS use one word for one thing. How a sentence is built was open: many texts were passive ("konnte nicht
geladen werden"), long, or named people in the masculine form. KERN, the UX standard of the German administration, has
rules for this: [Sprache und Tonalität](https://www.kern-ux.de/design-system/sprache_und_tonalitaet/) (read at 2.10.1).

## Decision

### 1. German follows KERN

| Rule | Not | But |
|---|---|---|
| Say who acts: "Sie" or "TALOS" | Das Dokument wurde importiert | TALOS hat das Dokument importiert |
| Verbs instead of nouns | Durchführung der Prüfung | Prüfen Sie |
| **At most 20 words** in a sentence, at most two subordinate clauses | | two sentences |
| First what happened, then what to do | | TALOS konnte die Datei nicht lesen. Laden Sie … |
| Specialist words only where users know them at work | | {@control}, {@profile}, Back-Matter |
| Friendly, never servile or funny; "Sie" | Bitte prüfen | Prüfen Sie |

The passive stays where nobody needs to know who acts ("Was wird geprüft?"). *(engineering)*

### 2. People have no gender (PO)
Address them ("Sie"), or use a neutral word: "Nutzende", "Zuständige", "erstellende Partei", "herausgebende Stelle". No
asterisk, slash or capital I. KERN allows a colon ("Nutzer:innen") where nothing else works; so far TALOS does not need it.
"Anwenderkatalog" is BSI's name for a kind of catalog and stays.

### 3. English in spirit (PO)
Clear and simple comes first. The same ideas apply, but no rule is followed where the sentence would be harder to understand.
There is no guard for English.

### 4. Texts of others stay
OSCAL names (ADR-0084), BSI's messages (ADR-0061) and the content of documents are not rewritten.

## Consequences

**Positive:** a message says who did what and what comes next; a long sentence or a masculine form fails a test.
**Negative:** some hints have more, shorter sentences. A test cannot judge the passive or the tone; reviews must.

## Tests
TEST-LANG-01: sentence length, neutral words, office German, "Sie".
