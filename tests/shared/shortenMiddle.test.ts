/**
 * Shortening in the middle (ADR-0076 §3): what tells two names apart is often at their end. Names that would look the same
 * keep the part that differs.
 * Covers TEST-SHORTEN-01. Decision IDs: ADR-0076.
 */
import { describe, expect, it } from 'vitest';
import { shortenMiddle, shortenNames } from '@/shared/shortenMiddle';

it.each([
  ['Serverraum', 10, 'Serverraum'],
  ['Serverraum 1', 10, 'Serve…um 1'],
  ['Serverraum 2', 10, 'Serve…um 2'],
  ['Serverraum 1', 9, 'Serv…um 1'],
  ['Mail  server  Köln', 12, 'Mail…Köln'],
  ['🏢🏢🏢🏢🏢🏢', 5, '🏢🏢…🏢🏢'],
])('%s in %i characters: %s', (text, max, short) => expect(shortenMiddle(text, max)).toBe(short));

describe('names that stand together', () => {
  it.each([
    ['nothing to do', 20, ['Mail', 'Web'], ['Mail', 'Web']],
    ['different at the end', 20, ['Webserver Produktion Nr. 1', 'Webserver Produktion Nr. 2'], ['Webserver…ion Nr. 1', 'Webserver…ion Nr. 2']],
    ['whole words of the difference', 20, ['Webserver Produktion Nord Rechenzentrum', 'Webserver Produktion Süd Rechenzentrum'], ['Webserv…Nord…zentrum', 'Webserve…Süd…zentrum']],
    ['only one has a word more', 20, ['Webserver Produktion Rechenzentrum', 'Webserver Produktion Nord Rechenzentrum'], ['Webserver…enzentrum', 'Webserv…Nord…zentrum']],
    ['the same name twice', 10, ['Serverraum Nord', 'Serverraum Nord'], ['Serve…Nord', 'Serve…Nord']],
  ])('%s', (_, max, names, short) => expect(shortenNames(names, max)).toEqual(short));

  it.each([
    ['a long difference', ['Webserver Abteilung Forschung Nord Rechenzentrum', 'Webserver Abteilung Forschung und Entwicklung Rechenzentrum']],
    ['three, two of them closer', ['Webserver Halle Nord Regal 1 Rechenzentrum', 'Webserver Halle Nord Regal 2 Rechenzentrum', 'Webserver Halle West Regal 1 Rechenzentrum']],
    ['no words', ['aaaaaaaaaaaaaaaaaa1aaaaaaaaaaaaaaaaaa', 'aaaaaaaaaaaaaaaaaa2aaaaaaaaaaaaaaaaaa']],
    ['a difference that is alike at both ends', ['Webserver Produktion Abcdefgh1hgfedcbA Rechenzentrum', 'Webserver Produktion Abcdefgh2hgfedcbA Rechenzentrum', 'Webserver Produktion Zbcdefgh2hgfedcbZ Rechenzentrum']],
    ['emoji', ['Rechenzentrum 🏢🏢🏢🏢🏠🏢🏢🏢🏢 Rechenzentrum', 'Rechenzentrum 🏢🏢🏢🏢🏭🏢🏢🏢🏢 Rechenzentrum']],
  ])('stay apart and are never too long: %s', (_, names) => {
    const short = shortenNames(names, 20);
    expect(new Set(short).size).toBe(names.length);
    for (const s of short) expect([...s].length).toBeLessThanOrEqual(20);
    expect(short.join('')).not.toMatch(/\p{Surrogate}/u);
  });

  it('ends, however little room there is', () => {
    for (let max = 1; max < 12; max++)
      for (const s of shortenNames(['Webserver Nord Halle', 'Webserver West Halle'], max)) expect([...s].length).toBeLessThanOrEqual(max);
  });
});
