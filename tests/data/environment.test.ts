/**
 * The environment as one zip (ADR-0081 §6): assets, SSP groups and documents in full, unchanged BSI library documents by
 * name; loading it adds what is missing and never changes what is there. Decision IDs: ADR-0001, ADR-0081, ADR-0042,
 * ADR-0043. Covers TEST-ENV-02.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { IDBFactory } from 'fake-indexeddb';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { _resetDbForTests, getDb } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { buildEnvironmentZip, readEnvironmentZip, storeEnvironment } from '@/data/environment';
import { loadExampleDocuments, storeExampleDocuments } from '@/data/exampleDocuments';
import { loadLibraryDocuments } from '@/data/libraryDocuments';
import { createSspGroup, getAllSspGroups } from '@/data/sspGroupRepository';
import { findReferenced } from '@/data/referenceResolution';
import type { SystemSecurityPlan } from '@/models/ssp';

const policy = readFileSync(join(process.cwd(), 'tests/data/bsi/passwortrichtlinie-component_definition.json'), 'utf8');
const POLICY = { type: 'componentDefinition' as const, title: 'Passwortrichtlinie', documentId: '4f91cd96-26fa-475b-9f59-32674a745671' };
const asset = (assetId: string, name: string) => ({ assetId, name, assetType: 't1', description: '', securitySensitivityLevel: '', informationTypes: '' });

function freshDatabase() {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
}

async function fill() {
  await storeExampleDocuments(await loadExampleDocuments('2027-06-01'), 'merge');
  const fetch = vi.fn(async () => new Response(policy)) as unknown as typeof globalThis.fetch;
  await loadLibraryDocuments([POLICY], { deps: { fetch } });
  const db = await getDb();
  await db.put('assetTypes', { uuid: 't1', title: 'Server' } as never);
  await db.put('assets', asset('S1', 'Mail server'));
  await createSspGroup({ uuid: 'g1', title: 'Bonn' });
}

beforeEach(freshDatabase);

describe('buildEnvironmentZip', () => {
  it('holds everything of one’s own and only names what the BSI library has', async () => {
    await fill();
    const { bytes, counts } = await buildEnvironmentZip();
    const files = unzipSync(bytes);
    expect(counts).toEqual({ documents: 21, library: 1, assets: 1 });
    expect(Object.keys(files).filter((f) => f.startsWith('documents/'))).toHaveLength(21);
    expect(Object.keys(files).some((f) => f.includes('componentDefinition'))).toBe(false);
    expect(JSON.parse(strFromU8(files['library-documents.json']!)).documents).toEqual([
      { ...POLICY, type: 'component-definition' },
    ]);
  });

  it('takes a library document along once it was edited', async () => {
    await fill();
    const repo = ArtifactRepository.forType('componentDefinition');
    const [record] = await repo.getAll();
    await repo.update(record!.uuid, record!.artifact);
    expect((await buildEnvironmentZip()).counts).toMatchObject({ documents: 22, library: 0 });
  });
});

describe('loading it', () => {
  it('restores an empty workspace, references included', async () => {
    await fill();
    const { bytes } = await buildEnvironmentZip();
    freshDatabase();
    const environment = readEnvironmentZip(bytes);
    expect(environment.library).toEqual([expect.objectContaining(POLICY)]);
    expect(await storeEnvironment(environment)).toEqual({ added: 21, kept: 0, failed: [], assets: 1, groups: 11 });

    const ssps = await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').getAll();
    const profiles = await ArtifactRepository.forType('profile').getAll();
    expect(ssps).toHaveLength(6);
    for (const { artifact } of ssps) expect(findReferenced({ href: artifact.importProfile.href, backMatter: artifact.backMatter }, profiles)).toBeDefined();
    const groups = await getAllSspGroups();
    expect(groups).toHaveLength(11); // one of its own, ten of the example (ADR-0087)
    expect(groups).toContainEqual({ uuid: 'g1', title: 'Bonn' });
  });

  it('adds nothing twice and leaves what was changed since alone', async () => {
    await fill();
    const environment = readEnvironmentZip((await buildEnvironmentZip()).bytes);
    const repo = ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');
    const [first] = await repo.getAll();
    await repo.update(first!.uuid, { ...first!.artifact, metadata: { ...first!.artifact.metadata, title: 'Edited' } });
    await (await getDb()).put('assets', asset('S1', 'Renamed'));
    expect(await storeEnvironment(environment)).toEqual({ added: 0, kept: 21, failed: [], assets: 0, groups: 0 });
    expect((await repo.get(first!.uuid))!.artifact.metadata.title).toBe('Edited');
    expect((await (await getDb()).get('assets', 'S1'))!.name).toBe('Renamed');
  });

  it('goes on after a file that cannot be read and names it', async () => {
    const files = unzipSync((await buildEnvironmentZip()).bytes);
    const environment = readEnvironmentZip(zipSync({ ...files, 'documents/broken.json': strToU8('{') }));
    expect(await storeEnvironment(environment)).toMatchObject({ added: 0, failed: ['broken.json'] });
  });

  it.each([
    ['no zip', strToU8('hello'), 'not-a-zip'],
    ['another zip', zipSync({ 'a.txt': strToU8('a') }), 'not-an-environment'],
    ['a newer format', zipSync({ 'environment.json': strToU8('{"format":"talos-environment","version":2}') }), 'newer-version'],
  ])('refuses %s', (_, bytes, code) => {
    expect(() => readEnvironmentZip(bytes)).toThrow(expect.objectContaining({ code }));
  });

  it('refuses a file that unpacks to more than the limit', () => {
    const big = zipSync({ 'environment.json': strToU8('{"format":"talos-environment","version":1}'), 'documents/a.json': new Uint8Array(3000) });
    expect(() => readEnvironmentZip(big, 2000)).toThrow(expect.objectContaining({ code: 'too-large' }));
  });
});
