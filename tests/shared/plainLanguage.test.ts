/**
 * Plain language after the KERN UX standard (ADR-0085): short German sentences, words for everybody, no office German.
 * English follows in spirit and has no guard. Decision IDs: ADR-0001, ADR-0085, ADR-0012. Covers TEST-LANG-01.
 */
import { describe, expect, it } from 'vitest';
import { de } from '../resolvedTexts';

const MAX_WORDS = 20;
/** A placeholder and an OSCAL name count as one word each; signs between spaces are none. */
const sentences = (text: string) => text.split(/(?<=[.!?…])[“”)]*\s+/u);
const wordCount = (sentence: string) =>
  sentence.replace(/\{[^}]*\}|`[^`]*`/g, 'x').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

/** The name of BSI's kind of catalog. */
const PROPER_NAMES = /Anwenderkatalog\w*/g;
const MASCULINE = /(?<!\p{L})(Benutzer|Nutzer|Anwender|Ersteller|Herausgeber|Prüfer|Auditor|Betreiber|Bearbeiter|Besitzer|Administrator|Autor|Mitarbeiter)(s|n|en|innen)?(?!\p{L})|(?<!\p{L})Ersteller-/u;
const SIGNS = /\p{L}(\*|\/-?|_|I)in(nen)?(?!\p{L})/u;
const OFFICE_GERMAN = /(?<!\p{L})(mittels|bezüglich|gemäß|hinsichtlich|erfolgt|erfolgen|durchgeführt|vorgenommen|selbige|obig|untenstehend|ggf|bzw|falls vorhanden|verpflichtend)\p{L}*/iu;

const found = (rule: RegExp) => Object.entries(de).filter(([, text]) => rule.test(text.replace(PROPER_NAMES, '')));

describe('de.json', () => {
  it('counts words, not signs, up to the end of a sentence', () => {
    expect(sentences('Eins zwei. Drei {a b} – vier!').map(wordCount)).toEqual([2, 3]);
  });

  it(`has no sentence of more than ${MAX_WORDS} words`, () => {
    const long = Object.entries(de).flatMap(([k, text]) => sentences(text).filter((s) => wordCount(s) > MAX_WORDS).map((s) => `${k} (${wordCount(s)}): ${s}`));
    expect(long).toEqual([]);
  });

  it('names people without a gender', () => {
    expect(found(MASCULINE)).toEqual([]);
    expect(found(SIGNS)).toEqual([]);
  });

  it('avoids office German', () => expect(found(OFFICE_GERMAN)).toEqual([]));

  it('says "Sie"', () => expect(found(/(?<!\p{L})(du|dir|dich|dein\p{L}*|euch|euer)(?!\p{L})/iu)).toEqual([]));
});
