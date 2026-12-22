/**
 * Document language and keywords: read in any namespace, written in the TALOS namespace on export
 * (PO decisions 2026-12-12). Decision IDs: ADR-0001, ADR-0045, ADR-0044, ADR-0040.
 * Covers TEST-DOCPROPS-01.
 *
 * Fixture `bsi/kernel-labelled-excerpt.json`: BSI "Stand der Technik Kernel" excerpt (CC-BY-SA-4.0,
 * © BSI) whose metadata carries `language: de` in the BSI namespace.
 */
import { describe, it, expect } from 'vitest';
import {
  getDocumentLanguage,
  getDocumentKeywords,
  primaryLanguage,
  languageDiffers,
  withDocumentLanguage,
  withDocumentKeywords,
  normalizeDocumentProps,
} from '@/models/documentProps';
import { TALOS_NS } from '@/models/talosProps';
import { buildExportDocument } from '@/models/exportDocument';
import { parseOscalUpload } from '@/data/fileIo';
import type { Prop } from '@/models/oscalBase';
import type { Catalog } from '@/models/catalog';
import kernelJson from '../data/bsi/kernel-labelled-excerpt.json';

const BSI_NS = 'https://github.com/BSI-Bund/Stand-der-Technik-Bibliothek/tree/main/documentation/namespaces';
const SDT_NS = 'https://bsi.bund.de/ns/sdt';

describe('getDocumentLanguage', () => {
  it('reads `language` in any namespace (BSI sample)', () => {
    expect(getDocumentLanguage([{ name: 'language', value: 'de', ns: BSI_NS }])).toBe('de');
    expect(getDocumentLanguage([{ name: 'language', value: 'en' }])).toBe('en');
  });

  it("prefers TALOS's own prop, ignores blank values, trims", () => {
    const props: Prop[] = [
      { name: 'language', value: '  ', ns: BSI_NS },
      { name: 'language', value: 'fr', ns: BSI_NS },
      { name: 'language', value: ' de ', ns: TALOS_NS },
    ];
    expect(getDocumentLanguage(props)).toBe('de');
    expect(getDocumentLanguage(props.slice(0, 2))).toBe('fr');
    expect(getDocumentLanguage(undefined)).toBeUndefined();
  });
});

describe('getDocumentKeywords', () => {
  it('reads every `keywords` prop in any namespace, split on commas, trimmed, de-duplicated', () => {
    const props: Prop[] = [
      { name: 'keywords', value: 'Information Security Management System', ns: SDT_NS },
      { name: 'keywords', value: 'ISMS, Cloud ,, cloud', ns: BSI_NS },
      { name: 'keywords', value: 'Netze', ns: TALOS_NS },
      { name: 'other', value: 'x' },
    ];
    expect(getDocumentKeywords(props)).toEqual(['Information Security Management System', 'ISMS', 'Cloud', 'Netze']);
  });

  it('is empty without keywords', () => {
    expect(getDocumentKeywords([])).toEqual([]);
  });
});

describe('languages', () => {
  it('compares only the primary subtag, case-insensitively', () => {
    expect(primaryLanguage('de-DE')).toBe('de');
    expect(primaryLanguage('EN_us')).toBe('en');
    expect(languageDiffers('de-DE', 'de')).toBe(false);
    expect(languageDiffers('de', 'en')).toBe(true);
    expect(languageDiffers(undefined, 'en')).toBe(false);
  });
});

describe('writing (TALOS namespace)', () => {
  const foreign: Prop[] = [
    { name: 'export-tool', value: 'astra', ns: BSI_NS },
    { name: 'language', value: 'de', ns: BSI_NS },
    { name: 'keywords', value: 'A, B', ns: SDT_NS },
  ];

  it('withDocumentLanguage replaces every language prop by one TALOS-ns prop; blank removes it', () => {
    expect(withDocumentLanguage(foreign, 'en')).toEqual([
      { name: 'export-tool', value: 'astra', ns: BSI_NS },
      { name: 'keywords', value: 'A, B', ns: SDT_NS },
      { name: 'language', value: 'en', ns: TALOS_NS },
    ]);
    expect(withDocumentLanguage(foreign, ' ').some((p) => p.name === 'language')).toBe(false);
  });

  it('withDocumentKeywords writes one TALOS-ns prop per keyword', () => {
    expect(withDocumentKeywords(foreign, ['X', ' Y ', '', 'x'])).toEqual([
      { name: 'export-tool', value: 'astra', ns: BSI_NS },
      { name: 'language', value: 'de', ns: BSI_NS },
      { name: 'keywords', value: 'X', ns: TALOS_NS },
      { name: 'keywords', value: 'Y', ns: TALOS_NS },
    ]);
  });

  it('normalizeDocumentProps keeps values, moves them into the TALOS namespace, keeps other props', () => {
    expect(normalizeDocumentProps(foreign)).toEqual([
      { name: 'export-tool', value: 'astra', ns: BSI_NS },
      { name: 'language', value: 'de', ns: TALOS_NS },
      { name: 'keywords', value: 'A', ns: TALOS_NS },
      { name: 'keywords', value: 'B', ns: TALOS_NS },
    ]);
    const plain: Prop[] = [{ name: 'export-tool', value: 'astra', ns: BSI_NS }];
    expect(normalizeDocumentProps(plain)).toBe(plain);
  });
});

describe('export document', () => {
  it('a BSI catalog exports its language in the TALOS namespace, other BSI props untouched', () => {
    const { record } = parseOscalUpload<Catalog>(JSON.stringify(kernelJson));
    const doc = buildExportDocument('catalog', record.artifact) as { catalog: { metadata: { props: Prop[] } } };
    const props = doc.catalog.metadata.props;
    expect(props.filter((p) => p.name === 'language')).toEqual([{ name: 'language', value: 'de', ns: TALOS_NS }]);
    expect(props.find((p) => p.name === 'export-tool')).toEqual({ name: 'export-tool', value: 'astra', ns: BSI_NS });
    // the stored artifact is not changed
    expect(record.artifact.metadata.props?.find((p) => p.name === 'language')?.ns).toBe(BSI_NS);
  });
});
