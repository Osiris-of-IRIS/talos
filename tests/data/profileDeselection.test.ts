/**
 * Saving a profile records the controls it dropped (ADR-0055 §4, amended 2026-12-19): a control
 * deselected in TALOS shows as "no longer a requirement" on the SSPs that use the profile, also when
 * the bootstrap assistant regenerates a baseline; a control added beyond the baseline does not.
 * Covers TEST-UPDATE-05.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { importWithIdentity } from '@/data/identityImport';
import { saveProfile } from '@/data/saveProfile';
import { loadWorkspaceIndex } from '@/data/workspaceIndex';
import { requirementStateResolver } from '@/data/requirementState';
import { applyBootstrapPlans } from '@/features/bootstrap/applyPlans';
import { categoryCorrelationKey } from '@/features/bootstrap/bootstrapProvenance';
import { parseOscalDocument } from '@/models/envelope';
import type { Catalog } from '@/models/catalog';
import type { Profile } from '@/models/profile';
import type { SystemSecurityPlan } from '@/models/ssp';
import v1 from './updates/catalog-v1.json';
import profileJson from './updates/profile.json';
import sspJson from './updates/ssp.json';

const id = (n: number) => `_b200000${n}-0000-4000-8000-00000000000${n}`;
const profiles = ArtifactRepository.forType<Profile>('profile');
async function load(doc: unknown) {
  const { type, artifact } = parseOscalDocument(structuredClone(doc));
  return importWithIdentity({ type, artifact, origin: 'imported', source: 'upload' });
}
async function states() {
  const ssp = (await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').getAll())[0]!.artifact;
  const stateOf = requirementStateResolver(await loadWorkspaceIndex(), ssp.importProfile?.href, ssp.backMatter);
  return ssp.controlImplementation.implementedRequirements.map((r) => stateOf(r.controlId).state);
}
const select = (p: Profile, ids: number[]): Profile => ({
  ...p,
  imports: [{ href: p.imports[0]!.href, includeControls: [{ withIds: ids.map(id) }] }],
});

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});

describe('saveProfile', () => {
  it('a deselected control is no longer a requirement; selecting it again makes it one', async () => {
    for (const d of [v1, profileJson, sspJson]) await load(d);
    const stored = (await profiles.getAll())[0]!;
    await saveProfile(stored.uuid, select(stored.artifact, [1, 3, 4]));
    expect(await states()).toEqual(['required', 'removed', 'required', 'required']);
    expect((await profiles.get(stored.uuid))!.removedControls!.map((c) => c.title)).toEqual(['Lock the server room']);

    await saveProfile(stored.uuid, select(stored.artifact, [1, 2, 3, 4]));
    expect(await states()).toEqual(['required', 'required', 'required', 'required']);
    expect((await profiles.get(stored.uuid))!.removedControls).toEqual([]);
  });

  it('a control that was never in the baseline stays a requirement', async () => {
    const narrow = structuredClone(profileJson) as unknown as { profile: { imports: unknown[] } };
    narrow.profile.imports = [{ href: '#d4000000-0000-4000-8000-0000000000aa', 'include-controls': [{ 'with-ids': [id(1), id(3)] }] }];
    for (const d of [v1, narrow, sspJson]) await load(d);
    const stored = (await profiles.getAll())[0]!;
    await saveProfile(stored.uuid, select(stored.artifact, [1]));
    expect(await states()).toEqual(['required', 'required', 'removed', 'required']);
  });

  it('saves without recording anything when a source is missing', async () => {
    await load(profileJson);
    const stored = (await profiles.getAll())[0]!;
    await saveProfile(stored.uuid, select(stored.artifact, [1]));
    const after = (await profiles.get(stored.uuid))!;
    expect(after.artifact.imports[0]!.includeControls).toBeDefined();
    expect(after.removedControls).toBeUndefined();
  });
});

describe('bootstrap re-run', () => {
  it('records what a regenerated baseline no longer selects', async () => {
    await load(v1);
    const catalog = (await ArtifactRepository.forType<Catalog>('catalog').getAll())[0]!;
    const plan = (ids: number[]) => ({
      correlationKey: categoryCorrelationKey('19c946fc-e991-44ee-87c5-7bbe5d5aaf55'),
      title: 'Baseline', catalogUuid: catalog.uuid, catalogTitle: 'Update Sample', controlIds: ids.map(id),
    });
    await applyBootstrapPlans([], { profiles: [plan([1, 2])] });
    await applyBootstrapPlans([], { profiles: [plan([1])] });
    expect((await profiles.getAll())[0]!.removedControls!.map((c) => c.id)).toEqual([id(2)]);
  });
});
