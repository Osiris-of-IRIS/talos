/**
 * Messages of the data layer (ADR-0095): every code has a text in both languages with the same parameters, and every kind of
 * error is worded; one nobody expected stands inside a sentence of the user's language.
 * Decision IDs: ADR-0001, ADR-0095, ADR-0012, ADR-0039. Covers TEST-MSG-01.
 */
import { describe, expect, it } from 'vitest';
import { UpstreamLoadError } from '@/data/upstreamFetch';
import { parseOscalUpload } from '@/data/fileIo';
import { MESSAGE_CODES, UserError } from '@/models/appMessage';
import { checkImportOscalVersion, OSCAL_WRAPPER_KEYS } from '@/models/oscalBase';
import { errorDetail, errorMessage, messageText } from '@/shared/messages';
import { tDe, tEn } from '../messageTexts';
import * as texts from '../resolvedTexts';

const de: Record<string, string> = texts.de;
const en: Record<string, string> = texts.en;

const caught = (run: () => unknown): unknown => {
  try {
    run();
  } catch (error) {
    return error;
  }
  throw new Error('It did not throw.');
};
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('texts', () => {
  it.each(MESSAGE_CODES)('%s: in both languages, with the same parameters', (code) => {
    const key = `message_${code}`;
    expect(en[key]).toBeTruthy();
    expect(de[key]).toBeTruthy();
    expect(de[key]).not.toBe(en[key]);
    expect(placeholders(de[key]!)).toEqual(placeholders(en[key]!));
  });
  it('there is no text without a code', () => {
    expect(Object.keys(en).filter((k) => k.startsWith('message_')).sort()).toEqual(MESSAGE_CODES.map((c) => `message_${c}`).sort());
  });
  it('kinds of documents have the name the app gives them', () => {
    const wrong = { code: 'oscal-type-wrong', params: { expected: 'componentDefinition', got: 'catalog' } } as const;
    expect(messageText(tDe, wrong)).toMatch(/Komponentendefinition.*Katalog|Katalog.*Komponentendefinition/);
    expect(messageText(tEn, { code: 'oscal-type-wrong', params: { expected: 'catalog,profile', got: 'mappingCollection' } })).toMatch(/Mapping.*Catalog, Profile/);
    for (const type of Object.keys(OSCAL_WRAPPER_KEYS)) expect(en[`document_type_${type}`], type).toBeTruthy();
  });
});

describe('errorMessage', () => {
  it('words what an upload can go wrong with', () => {
    expect(errorMessage(tDe, caught(() => parseOscalUpload('{')))).toBe(de['message_json-invalid']);
    expect(errorMessage(tEn, caught(() => parseOscalUpload('{"a":1,"b":2}')))).toMatch(/2.*a, b/);
  });
  it('words OSCAL versions and failures of the library', () => {
    const version = caught(() => checkImportOscalVersion('2.0.0'));
    expect(errorMessage(tEn, version)).toMatch(/"2\.0\.0".*1\.x only/);
    expect(errorMessage(tDe, version)).toMatch(/2\.0\.0.*nur OSCAL 1\.x/);
    const upstream = new UpstreamLoadError('raw', { resource: 'library-artifact', url: 'https://example.org/x.json', status: 404, detail: 'HTTP 404', title: 'Keycloak' });
    expect(errorMessage(tEn, upstream)).toMatch(/Keycloak.*HTTP 404/);
  });
  it.each([new Error('QuotaExceeded'), 'QuotaExceeded'])('an unexpected error stands in a sentence: %s', (error) => {
    expect(errorMessage(tDe, error)).toMatch(/^\p{Lu}.* .*QuotaExceeded/u);
    expect(errorMessage(tDe, error)).not.toBe('QuotaExceeded');
  });
  it('as a detail of another sentence, it is the bare error; a known one is worded', () => {
    expect(errorDetail(tDe, new Error('QuotaExceeded'))).toBe('QuotaExceeded');
    expect(errorDetail(tDe, new UserError('json-invalid', {}, 'File is not valid JSON.'))).toBe(de['message_json-invalid']);
  });
});
