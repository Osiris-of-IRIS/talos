/**
 * Pairing a workspace record with its BSI library entry and telling whether a newer version is
 * published (todo "Keep the document-id when adopting, and detect new versions", PO 2026-12-13).
 * Decision IDs: ADR-0001, ADR-0046, ADR-0043. Covers TEST-PUBVER-01.
 */
import { describe, it, expect } from 'vitest';
import { publishedVersionOf, formatVersionDate } from '@/models/publishedVersion';
import type { IdentityRecord } from '@/models/artifactIdentity';
import type { OscalArtifact } from '@/models/oscalBase';
import type { LibraryManifestEntry } from '@/data/libraryLoader';

const GS_ID = 'ebe77c16-3ddc-42ce-8d53-eff5b6e23334';
const RFC9562 = 'https://www.ietf.org/rfc/rfc9562';

function entry(extra: Partial<LibraryManifestEntry>): LibraryManifestEntry {
  return {
    path: 'control_layer/Grundschutz++/Grundschutz++-resolved_catalog.json',
    artifactType: 'catalog',
    title: 'Grundschutz++',
    category: 'Anwenderkatalog',
    sha: 'x',
    size: 1,
    documentIds: [GS_ID],
    version: '2026-12-04T02:58:12.236022+00:00',
    lastModified: '2026-12-04T02:58:15Z',
    ...extra,
  };
}

const profileEntry = entry({
  path: 'control_layer/Grundschutz++/sources/profiles/Grundschutz++-profile.json',
  artifactType: 'profile',
  lastModified: '2026-12-04T02:58:12.236012+00:00',
});

function record(meta: Partial<OscalArtifact['metadata']>, identity?: IdentityRecord['identity']): IdentityRecord {
  return {
    uuid: 'r1',
    artifact: {
      uuid: 'r1',
      metadata: { title: 'GS++', oscalVersion: '1.2.3', version: '1', lastModified: '2026-11-19T08:31:48.5Z', ...meta },
    } as OscalArtifact,
    ...(identity ? { identity } : {}),
  };
}

const ours = (lastModified: string, version = '2026-11-19T08:31:48.012242+00:00') =>
  record({ documentIds: [{ scheme: RFC9562, identifier: GS_ID }], version, lastModified });

describe('publishedVersionOf', () => {
  it('newer: the library entry was modified later than the copy', () => {
    const p = publishedVersionOf('catalog', ours('2026-11-19T08:31:52Z'), [entry({}), profileEntry]);
    expect(p?.state).toBe('newer');
    expect(p?.entry.artifactType).toBe('catalog');
  });

  it('pairs per artifact type: BSI catalog and profile share a document-id', () => {
    const p = publishedVersionOf('profile', ours('2026-11-19T08:31:52Z'), [entry({}), profileEntry]);
    expect(p?.entry.path).toBe(profileEntry.path);
    expect(publishedVersionOf('componentDefinition', ours('2026-11-19T08:31:52Z'), [entry({}), profileEntry])).toBeUndefined();
  });

  it('current: same version and the same instant (nanoseconds and offset normalized)', () => {
    const copy = ours('2026-12-04T02:58:15.000+00:00', '2026-12-04T02:58:12.236022+00:00');
    expect(publishedVersionOf('catalog', copy, [entry({})])?.state).toBe('current');
  });

  it('older: the copy is newer than the bundled index (e.g. uploaded from BSI directly)', () => {
    expect(publishedVersionOf('catalog', ours('2026-12-10T00:00:00Z'), [entry({})])?.state).toBe('older');
  });

  it('differs: another version but no comparable dates', () => {
    expect(publishedVersionOf('catalog', ours('not a date'), [entry({})])?.state).toBe('differs');
  });

  it('matches the identifier whatever the scheme', () => {
    const copy = record({ documentIds: [{ scheme: 'http://www.ietf.org/rfc/rfc4122', identifier: GS_ID.toUpperCase() }] });
    expect(publishedVersionOf('catalog', copy, [entry({})])).toBeDefined();
  });

  it('falls back to the recorded library path when the copy has no document-id', () => {
    const copy = record({}, { libraryPath: entry({}).path });
    expect(publishedVersionOf('catalog', copy, [entry({})])?.entry.path).toBe(entry({}).path);
  });

  it('a document-id match wins over a path match', () => {
    const byPath = entry({ path: 'control_layer/Other/x.json', documentIds: ['other'] });
    const copy = { ...ours('2026-11-19T08:31:52Z'), identity: { libraryPath: byPath.path } };
    expect(publishedVersionOf('catalog', copy, [byPath, entry({})])?.entry.path).toBe(entry({}).path);
  });

  it('a publisher id on both sides that differs vetoes the path fallback (ADR-0043 §1)', () => {
    const copy = record({ documentIds: [{ scheme: RFC9562, identifier: 'someone-else' }] }, { libraryPath: entry({}).path });
    expect(publishedVersionOf('catalog', copy, [entry({})])).toBeUndefined();
  });

  it('no match: not from the library', () => {
    expect(publishedVersionOf('catalog', record({}), [entry({})])).toBeUndefined();
  });
});

describe('formatVersionDate', () => {
  it('formats BSI timestamps (nanoseconds) in the UI language, raw text when unparseable', () => {
    expect(formatVersionDate('2026-12-04T02:58:12.236022+00:00', 'en')).toBe('Dec 4, 2026');
    expect(formatVersionDate('2026-12-04T02:58:12.236022+00:00', 'de')).toBe('04.12.2026');
    expect(formatVersionDate('soon', 'en')).toBe('soon');
    expect(formatVersionDate(undefined, 'en')).toBe('');
  });
});
