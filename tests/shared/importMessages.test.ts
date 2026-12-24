/**
 * Localized wording for OSCAL import warnings (ADR-0007 version policy, ADR-0012 i18n):
 * structured codes from the data layer are rendered from the locale catalogs, never as the
 * English fallback text. Decision IDs: ADR-0001, ADR-0007, ADR-0012.
 * Covers TEST-IMPORTMSG-01 (feature_registry PLAT-004).
 */
import { describe, it, expect } from 'vitest';
import { tDe, tEn } from '../messageTexts';
import { formatImportWarning } from '@/shared/importMessages';
import { checkImportOscalVersion } from '@/models/oscalBase';

function warningFor(version: unknown) {
  const r = checkImportOscalVersion(version);
  if (r.level !== 'warning') throw new Error('expected a warning');
  return r.warning;
}

describe('formatImportWarning', () => {
  it('renders the off-version warning in English and German', () => {
    const w = warningFor('1.1.2');
    expect(formatImportWarning(tEn, w)).toBe('Imported as OSCAL 1.1.2; exporting will normalize to 1.2.3.');
    expect(formatImportWarning(tDe, w)).toMatch(/1\.1\.2.*1\.2\.3/);
    expect(formatImportWarning(tDe, w)).toMatch(/Export/);
    expect(formatImportWarning(tDe, w)).not.toBe(formatImportWarning(tEn, w));
  });

  it('renders the missing-version warning in both languages', () => {
    const w = warningFor(undefined);
    expect(formatImportWarning(tEn, w)).toMatch(/no metadata\.oscal-version/);
    expect(formatImportWarning(tDe, w)).toMatch(/keine OSCAL-Version \(metadata\.oscal-version\)/);
  });
});
