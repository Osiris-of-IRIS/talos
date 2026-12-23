/**
 * One word for one thing (ADR-0083): terms are written once per language, in the `term_*` entries at the top of the language
 * files, and every other text refers to them. These guards keep it so. Decision IDs: ADR-0001, ADR-0083, ADR-0012, ADR-0052.
 * Covers TEST-TERMS-01.
 */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import en from '@/locales/en.json';
import de from '@/locales/de.json';
import { resolveTexts, type Language, type Texts } from '@/shared/locales';

const raw: Record<Language, Texts> = { en, de };
const texts: Record<Language, Texts> = { en: resolveTexts(en), de: resolveTexts(de) };
const languages: Language[] = ['en', 'de'];
const isTerm = (key: string) => key.startsWith('term_');
/** Nothing but a reference. */
const isReference = (text: string) => /^(@\w[\w-]*|\{@\^?[\w-]+\})$/.test(text);
/** Without placeholders, and without `names` of OSCAL (ADR-0084), which are no words of a language. */
const plain = (text: string) => text.replace(/\{[^}]*\}|`[^`]*`/g, '\u0000');

/** Texts that need another word than the glossary, and why. */
const OTHER_WORD: Record<string, string> = {
  app_tagline: 'What the letters of TALOS stand for.',
  component_type_desc_network: 'NIST: "boundary control" is no OSCAL control.',
};
/** Texts whose English word is a term, but means something else. */
const OTHER_TERM: Record<string, string> = {
  home_step_control: 'The heading of a step, not translated word by word.',
  bsi_rules_: 'What BSI\'s rule check finds (Hinweis) is no finding of an assessment (Feststellung).',
};
/** The same text in one language, two in the other, and why. */
const TWO_MEANINGS: Record<string, string> = {
  merge: 'A tab (Zusammenführung) and a button (Zusammenführen).',
  anforderung: 'German for "control" and for "requirement", as BSI writes it.',
  anforderungen: 'As above.',
  parameter: 'German has one form for one and for several.',
  'set-parameter': 'German has one form for one and for several.',
};

describe('references', () => {
  const t = { term_plan: 'plan', term_plans: 'plans', title: 'Title', a: '@title', b: '{@^plan} {name}: {@plans}', c: '@b' };
  it('take the text of another entry, of a term within a text, with a capital letter if asked', () => {
    expect(resolveTexts(t)).toMatchObject({ a: 'Title', b: 'Plan {name}: plans', c: 'Plan {name}: plans' });
  });
  it.each([
    ['to nothing', { a: '@gone' }],
    ['to an unknown term', { a: 'x {@gone}' }],
    ['in a circle', { a: '@b', b: '@a' }],
  ])('fail loudly when they lead %s', (_, bad) => expect(() => resolveTexts(bad)).toThrow(/"a"|"b"/));
});

describe.each(languages)('%s.json', (language) => {
  it('writes a term only in the glossary', () => {
    // "requirement" and "control" are one word in German: either reference will do.
    const terms = Object.entries(raw[language]).filter(([k]) => isTerm(k)).map(([k, text]) => [k, new RegExp(`(?<![\\p{L}-])${text}(?!\\p{L}|\\.\\w)`, 'iu')] as const);
    const found = Object.entries(raw[language])
      .filter(([k, text]) => !isTerm(k) && !OTHER_WORD[k] && !isReference(text))
      .flatMap(([k, text]) => terms.filter(([, term]) => term.test(plain(text))).map(([term]) => `${k}: "${text}" → {@${term.slice(5)}}`));
    expect(found).toEqual([]);
  });

  it('writes no text twice: the second one is a reference', () => {
    const seen = new Map<string, string>();
    const twice: string[] = [];
    for (const [key, text] of Object.entries(texts[language])) {
      if (isReference(raw[language][key]!)) continue;
      // Two entries may agree by chance in one language: only what is the same in both is the same.
      const both = languages.map((l) => texts[l][key]).join('\u0000');
      const first = seen.get(both);
      if (first) twice.push(`${key}: "${text}" → "@${first}"`);
      else seen.set(both, key);
    }
    expect(twice).toEqual([]);
  });

  it('avoids the words the glossary replaced', () => {
    const words: Record<Language, RegExp> = {
      en: /component definition|(?<!system )security (plan|concept)|star ?chart(?!s?\b)|ADR-\d|TEST-[A-Z]/i,
      de: /Kontroll|\bControls?\b|Bewertung|Workspace|Sicherheitskonzept|Component-Definition|\bZuordnung|Anmerkung|Implementierung|\bdas SSP\b|ADR-\d|TEST-[A-Z]/i,
    };
    const found = Object.entries(texts[language]).filter(([k, text]) => !OTHER_WORD[k] && words[language].test(plain(text)));
    expect(found).toEqual([]);
  });
});

describe('the code', () => {
  const files = (readdirSync('src', { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f));
  const code = files.map((f) => readFileSync(join('src', f), 'utf8').replace(/\/\*[\s\S]*?\*\/|(?<=^|\s)\/\/.*$/gm, '')).join('\n');

  it('uses every text, by its name or by a name it puts together', () => {
    const words = new Set(code.match(/[\w-]+/g));
    const starts = [...code.matchAll(/`([a-z][\w-]*_)\$\{/g)].map((m) => m[1]!).filter((start) => start !== 'term_');
    const referred = new Set(languages.flatMap((l) => Object.values(raw[l]).flatMap((text) => [...text.matchAll(/@\^?([\w-]+)/g)].map((m) => m[1]!))));
    const used = (key: string) =>
      words.has(key) || referred.has(key) || referred.has(key.replace(/^term_/, '')) || starts.some((s) => key.startsWith(s)) || words.has(key.replace(/_one$/, ''));
    expect(Object.keys(en).filter((key) => !used(key))).toEqual([]);
  });

  it('names decisions in logs only, where the id is a string of its own (ADR-0052)', () => {
    expect(code.replace(/'ADR-\d{4}'/g, '').match(/.*\b(ADR-\d{4}|TEST-[A-Z]+-).*/g) ?? []).toEqual([]);
  });
});

describe('both languages together', () => {
  it('say one thing in one way: the same text in one language is the same in the other', () => {
    const found = languages.flatMap((language, i) => {
      const other = languages[1 - i]!;
      const groups = new Map<string, Map<string, string>>();
      for (const key of Object.keys(en)) {
        const text = texts[language][key]!.toLowerCase();
        groups.set(text, (groups.get(text) ?? new Map<string, string>()).set(texts[other][key]!.toLowerCase(), key));
      }
      return [...groups].filter(([text, others]) => others.size > 1 && !TWO_MEANINGS[text]).map(([text, others]) => `${language} "${text}": ${[...others].map(([o, k]) => `"${o}" (${k})`).join(', ')}`);
    });
    expect(found).toEqual([]);
  });

  // A German compound cannot hold a reference, but it holds the word: "Basisprofil" is a baseline profile.
  it('use the term of the other language', () => {
    const terms = (text: string) => [...text.matchAll(/\{@\^?([\w-]+)\}/g)].map((m) => m[1]!);
    const found = languages.flatMap((language, i) => {
      const other = languages[1 - i]!;
      return Object.keys(en)
        .filter((k) => !Object.keys(OTHER_TERM).some((prefix) => k.startsWith(prefix)))
        .flatMap((k) =>
          terms(raw[language][k]!)
            .filter((term) => {
              const forms = [term, term.replace(/s$/, ''), `${term}s`].map((name) => raw[other][`term_${name}`]?.toLowerCase());
              return raw[other][`term_${term}`] !== undefined && !forms.some((form) => form && texts[other][k]!.toLowerCase().includes(form));
            })
            .map((term) => `${other}.json ${k}: "${texts[other][k]}" lacks "${raw[other][`term_${term}`]}"`),
        );
    });
    expect(found).toEqual([]);
  });

  it('the glossary comes first and is no reference itself', () => {
    for (const language of languages) {
      const keys = Object.keys(raw[language]);
      const count = keys.filter(isTerm).length;
      expect(count).toBeGreaterThan(20);
      expect(keys.slice(0, count).every(isTerm)).toBe(true);
      expect(keys.filter((k) => isTerm(k) && raw[language][k]!.includes('@'))).toEqual([]);
    }
  });
});
