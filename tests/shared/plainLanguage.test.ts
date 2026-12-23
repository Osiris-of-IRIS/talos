/**
 * Plain language after the KERN UX standard (ADR-0085): short German sentences, words for everybody, no office German.
 * English follows in spirit and has no guard. Decision IDs: ADR-0001, ADR-0085, ADR-0012. Covers TEST-LANG-01.
 */
import { describe, expect, it } from 'vitest';
import { breaking, DU, longSentences, MASCULINE, MAX_WORDS, OFFICE_GERMAN, sentences, SIGNS, wordCount } from '../plainGerman';
import { de } from '../resolvedTexts';

const found = (rule: RegExp) => breaking(de, rule);

describe('de.json', () => {
  it('counts words, not signs, up to the end of a sentence', () => {
    expect(sentences('Eins zwei. Drei {a b} – vier!').map(wordCount)).toEqual([2, 3]);
  });

  it(`has no sentence of more than ${MAX_WORDS} words`, () => {
    expect(longSentences(de)).toEqual([]);
  });

  it('names people without a gender', () => {
    expect(found(MASCULINE)).toEqual([]);
    expect(found(SIGNS)).toEqual([]);
  });

  it('avoids office German', () => expect(found(OFFICE_GERMAN)).toEqual([]));

  it('says "Sie"', () => expect(found(DU)).toEqual([]));
});
