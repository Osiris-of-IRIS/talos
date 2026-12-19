/**
 * Updating a loaded catalog or profile (ADR-0055) against IndexedDB: the preview handed to the
 * dialog, what an update stores, and the state of each SSP requirement afterwards — removed controls
 * keep their last known content, extra controls stay requirements, and nothing is called removed
 * when a source is missing.
 * Covers TEST-UPDATE-02.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests, type StoredArtifact } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { importWithIdentity, type IdentityChoice, type IdentityPrompt } from '@/data/identityImport';
import { loadWorkspaceIndex } from '@/data/workspaceIndex';
import { requirementStateResolver } from '@/data/requirementState';
import { serializeArtifact } from '@/data/fileIo';
import { parseOscalDocument } from '@/models/envelope';
import { logger } from '@/shared/logger';
import type { Catalog } from '@/models/catalog';
import type { Profile } from '@/models/profile';
import type { SystemSecurityPlan } from '@/models/ssp';
import v1 from './updates/catalog-v1.json';
import v2 from './updates/catalog-v2.json';
import profileJson from './updates/profile.json';
import sspJson from './updates/ssp.json';

const id = (n: number) => `_b200000${n}-0000-4000-8000-00000000000${n}`;
const answer = (choice: IdentityChoice) => vi.fn<(p: IdentityPrompt) => Promise<IdentityChoice>>(async () => choice);

async function load(doc: unknown, resolve?: (p: IdentityPrompt) => Promise<IdentityChoice>) {
  const { type, artifact } = parseOscalDocument(structuredClone(doc));
  return importWithIdentity({ type, artifact, origin: 'imported', source: 'upload' }, resolve);
}
const catalogs = () => ArtifactRepository.forType<Catalog>('catalog').getAll();
const ssp = async () => (await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').getAll())[0]!;

async function states(record?: StoredArtifact<SystemSecurityPlan>) {
  const r = record ?? (await ssp());
  const stateOf = requirementStateResolver(await loadWorkspaceIndex(), r.artifact.importProfile?.href, r.artifact.backMatter);
  return r.artifact.controlImplementation.implementedRequirements.map((ir) => stateOf(ir.controlId));
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});

describe('preview', () => {
  it('names the changes and the SSPs that implement a removed or withdrawn control', async () => {
    for (const d of [v1, profileJson, sspJson]) await load(d);
    const resolve = answer('cancel');
    await load(v2, resolve);
    const prompt = resolve.mock.calls[0]![0];
    if (prompt.kind !== 'other-version' || prompt.preview?.status !== 'ready') throw new Error('no preview');
    expect(prompt.preview.diff.removed.map((c) => c.id)).toEqual([id(2)]);
    expect(prompt.preview.ssps).toEqual([{ uuid: (await ssp()).uuid, title: 'Update Sample System', removed: 1, withdrawn: 1 }]);
    // Cancelled: nothing written.
    expect((await catalogs())[0]!.artifact.metadata.version).toBe('1.0.0');
    expect((await catalogs())[0]!.removedControls).toBeUndefined();
  });

  it('leaves out an SSP whose baseline does not build on the updated catalog', async () => {
    await load(v1);
    await load(sspJson); // its profile is not loaded
    const resolve = answer('cancel');
    await load(v2, resolve);
    const prompt = resolve.mock.calls[0]![0];
    if (prompt.kind !== 'other-version' || prompt.preview?.status !== 'ready') throw new Error('no preview');
    expect(prompt.preview.ssps).toEqual([]);
  });

  it('leaves out an SSP whose loaded baseline builds on another catalog with the same control', async () => {
    const other = structuredClone(v1) as unknown as { catalog: { uuid: string; metadata: Record<string, unknown> } };
    other.catalog.uuid = 'c5000000-0000-4000-8000-000000000002';
    other.catalog.metadata = { ...other.catalog.metadata, title: 'Other', 'document-ids': [{ identifier: 'other-catalog' }] };
    const profile = structuredClone(profileJson);
    profile.profile['back-matter'].resources[0]!['document-ids'] = [{ identifier: 'other-catalog' }] as never;
    profile.profile['back-matter'].resources[0]!.title = 'Other';
    for (const d of [v1, other, profile, sspJson]) await load(d);
    expect((await states()).map((s) => s.state)).toEqual(Array(4).fill('required'));
    const resolve = answer('cancel');
    await load(v2, resolve);
    const prompt = resolve.mock.calls[0]![0];
    if (prompt.kind !== 'other-version' || prompt.preview?.status !== 'ready') throw new Error('no preview');
    expect(prompt.preview.ssps).toEqual([]);
  });

  it('a profile is compared by its effective controls', async () => {
    for (const d of [v1, profileJson, sspJson]) await load(d);
    const next = structuredClone(profileJson) as { profile: Record<string, unknown> & { metadata: Record<string, unknown> } };
    next.profile.metadata.version = '2.0.0';
    next.profile.imports = [{ href: '#d4000000-0000-4000-8000-0000000000aa', 'include-controls': [{ 'with-ids': [id(1), id(3), id(4)] }] }];
    const resolve = answer('update');
    await load(next, resolve);
    const prompt = resolve.mock.calls[0]![0];
    if (prompt.kind !== 'other-version' || prompt.preview?.status !== 'ready') throw new Error('no preview');
    expect(prompt.preview.diff.removed.map((c) => c.id)).toEqual([id(2)]);
    // Still in the catalog, but this baseline dropped it.
    expect((await states())[1]).toMatchObject({ state: 'removed', control: { title: 'Lock the server room' } });
  });

  it('a profile whose sources are missing has no preview and records no removals', async () => {
    await load(profileJson);
    const next = structuredClone(profileJson);
    next.profile.metadata.version = '2.0.0';
    const resolve = answer('update');
    await load(next, resolve);
    expect(resolve.mock.calls[0]![0]).toMatchObject({ preview: { status: 'sources-missing' } });
    const [p] = await ArtifactRepository.forType<Profile>('profile').getAll();
    expect(p!.removedControls).toBeUndefined();
  });

  it('has no preview for other artifact types', async () => {
    await load(sspJson);
    const next = structuredClone(sspJson);
    next['system-security-plan'].metadata.version = '2.0.0';
    const resolve = answer('cancel');
    await load(next, resolve);
    expect(resolve.mock.calls[0]![0]).not.toHaveProperty('preview');
  });
});

describe('update in place', () => {
  it('marks requirements removed or withdrawn, keeps their last content and never edits the SSP', async () => {
    for (const d of [v1, profileJson, sspJson]) await load(d);
    const before = await ssp();
    expect((await states()).map((s) => s.state)).toEqual(['required', 'required', 'required', 'required']);

    const result = await load(v2, answer('update'));
    expect(result).toMatchObject({ outcome: 'updated', removedControls: 1 });
    const after = await states();
    expect(after.map((s) => s.state)).toEqual(['required', 'removed', 'required', 'withdrawn']);
    expect(after[1]!.control?.title).toBe('Lock the server room');
    expect(await ssp()).toEqual(before);
  });

  it('a returning control is a requirement again; the list is never exported', async () => {
    for (const d of [v1, profileJson, sspJson]) await load(d);
    await load(v2, answer('update'));
    const [c] = await catalogs();
    expect(c!.removedControls!.map((x) => x.id)).toEqual([id(2)]);
    expect(serializeArtifact(c!)).not.toContain('Lock the server room');
    const v3 = structuredClone(v1);
    v3.catalog.metadata.version = '3.0.0';
    await load(v3, answer('update'));
    expect((await states()).map((s) => s.state)).toEqual(['required', 'required', 'required', 'required']);
    expect((await catalogs())[0]!.removedControls!.map((x) => x.id)).toEqual([id(5)]);
  });

  it('keeping both removes nothing', async () => {
    for (const d of [v1, profileJson, sspJson]) await load(d);
    await load(v2, answer('keep-both'));
    expect((await catalogs()).every((c) => c.removedControls === undefined)).toBe(true);
  });

  it('logs counts with the decision id, no control ids', async () => {
    const info = vi.spyOn(logger, 'info').mockImplementation(() => undefined as never);
    await load(v1);
    await load(v2, answer('update'));
    const call = info.mock.calls.find((c) => (c[2] as { outcome?: string })?.outcome === 'updated')!;
    expect(call[1]).toContain('ADR-0055');
    expect(call[2]).toMatchObject({ added: 1, removed: 1, withdrawn: 1, changed: 1 });
    expect(JSON.stringify(call)).not.toContain(id(2));
    info.mockRestore();
  });
});

describe('requirement states without an update record', () => {
  it('an id nothing contains is removed when the baseline is complete', async () => {
    for (const d of [v2, profileJson, sspJson]) await load(d); // v1 was never loaded here
    const [, second] = await states();
    expect(second).toEqual({ state: 'removed' });
  });

  it('a control added beyond the baseline stays a requirement', async () => {
    for (const d of [v1, profileJson, sspJson]) await load(d);
    const other = structuredClone(v1) as unknown as { catalog: Record<string, unknown> & { metadata: Record<string, unknown> } };
    other.catalog.uuid = 'c5000000-0000-4000-8000-000000000001';
    other.catalog.metadata = { ...other.catalog.metadata, title: 'Other', 'document-ids': [{ identifier: 'other' }] };
    other.catalog.groups = [{ title: 'G', controls: [{ id: 'EXTRA.1', title: 'Extra' }] }];
    await load(other);
    const r = await ssp();
    r.artifact.controlImplementation.implementedRequirements[0]!.controlId = 'EXTRA.1';
    expect((await states(r))[0]).toMatchObject({ state: 'required', control: { id: 'EXTRA.1' } });
  });

  it('is unknown while the baseline or one of its sources is missing, and for a blank id', async () => {
    await load(sspJson);
    expect((await states()).map((s) => s.state)).toEqual(Array(4).fill('unknown'));
    await load(profileJson); // the catalog is still missing
    expect((await states()).map((s) => s.state)).toEqual(Array(4).fill('unknown'));
    await load(v1);
    const r = await ssp();
    r.artifact.controlImplementation.implementedRequirements[0]!.controlId = '';
    expect((await states(r))[0]!.state).toBe('unknown');
  });
});
