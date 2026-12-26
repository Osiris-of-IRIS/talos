/**
 * Which catalog the BSI viewer opens for a control (ADR-0008, amendment 2026-12-26): the one the control comes from, also when the
 * document builds on a profile, or on a profile of a profile. Decision IDs: ADR-0001, ADR-0008. Covers TEST-VIEWER-03.
 */
import { describe, it, expect } from 'vitest';
import { resolveControlForSource } from '@/data/catalogResolution';
import type { StoredArtifact } from '@/data/db';
import { requirementStateResolver } from '@/data/requirementState';
import { buildWorkspaceIndex } from '@/data/workspaceIndex';
import type { Catalog } from '@/models/catalog';
import type { Profile } from '@/models/profile';

const metadata = (title: string) => ({ title, version: '1', oscalVersion: '1.2.3', lastModified: '2026-12-01T10:00:00Z' });
const stored = <T extends { uuid: string }>(type: string, artifact: T, libraryPath?: string) =>
  ({ uuid: artifact.uuid, type, origin: 'user', artifact, ...(libraryPath ? { identity: { libraryPath } } : {}) }) as unknown as StoredArtifact<T>;
const catalog = (uuid: string, ids: string[], path?: string) =>
  stored<Catalog>('catalog', { uuid, metadata: metadata(uuid), controls: ids.map((id) => ({ id, title: id })) } as Catalog, path);
const profile = (uuid: string, ...sources: string[]) =>
  stored<Profile>('profile', { uuid, metadata: metadata(uuid), imports: sources.map((s) => ({ href: `#${s}`, includeAll: {} })) } as Profile);

// The first catalog has the same control id, but the profile does not build on it.
const catalogs = [catalog('other', ['A.1'], 'other.json'), catalog('meant', ['A.1'], 'meant.json'), catalog('own', ['B.1'])];
const index = buildWorkspaceIndex(catalogs, [profile('p', 'meant', 'own'), profile('p-of-p', 'p')]);

describe('the catalog a control comes from (TEST-VIEWER-03)', () => {
  it.each(['meant', 'p', 'p-of-p'])('SSP on %s', (baseline) => {
    expect(requirementStateResolver(index, `#${baseline}`, undefined)('A.1').catalogLibraryPath).toBe('meant.json');
  });

  it.each(['meant', 'p', 'p-of-p'])('control-implementation with the source %s', (source) => {
    expect(resolveControlForSource(index, `#${source}`, 'A.1')?.catalogLibraryPath).toBe('meant.json');
  });

  it('none for a control of a catalog without a public address', () => {
    expect(requirementStateResolver(index, '#p', undefined)('B.1')).toMatchObject({ state: 'required', control: { id: 'B.1' } });
    expect(requirementStateResolver(index, '#p', undefined)('B.1').catalogLibraryPath).toBeUndefined();
  });
});
