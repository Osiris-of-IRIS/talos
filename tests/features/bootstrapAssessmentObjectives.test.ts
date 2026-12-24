/**
 * Bootstrap baseline profiles carry generated assessment objectives (ADR-0057 §4, PO 2026-12-20):
 * controls of the catalog without their own objectives get marked objective + method parts as profile
 * alters; a re-run replaces only those, keeps the user's own alters, and drops them for controls
 * that meanwhile have their own. Generation of BSI-style plans fills `assessmentControls`.
 * Covers TEST-AP-03.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { applyBootstrapPlans } from '@/features/bootstrap/applyPlans';
import type { BootstrapProfilePlan } from '@/features/bootstrap/planBuilders';
import { generateBsi } from '@/features/bootstrap/generateBsi';
import { parseTargetObjectCategoriesCsv } from '@/models/targetObjectCategory';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseAssetWorkspaceJson } from '@/models/asset';
import type { Catalog } from '@/models/catalog';
import type { Control } from '@/models/control';
import type { Profile } from '@/models/profile';
import excerptDoc from '../data/bsi/grundschutz-plusplus-excerpt.json';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});

const CAT = '55555555-0000-4000-8000-000000000001';
const plain = (id: string): Control => ({
  id,
  title: id,
  parts: [{ id: `${id}_stm`, name: 'statement', prose: `${id} text` }],
});
const withObjective = (id: string): Control => ({
  ...plain(id),
  parts: [...plain(id).parts!, { id: `${id}_obj`, name: 'assessment-objective', prose: 'BSI' }],
});

const plan = (controls: Control[]): BootstrapProfilePlan => ({
  correlationKey: 'category:test',
  title: 'Cat — Test',
  catalogUuid: CAT,
  catalogTitle: 'Cat',
  controlIds: controls.map((c) => c.id),
  assessmentControls: controls,
});

const storedProfile = async () =>
  (await ArtifactRepository.forType<Profile>('profile').getAll())[0]!;
const generatedIds = (p: Profile) =>
  (p.modify?.alters ?? [])
    .filter((a) =>
      (a.adds ?? []).some((x) => (x.parts ?? []).some((pt) => pt.name === 'assessment-objective')),
    )
    .map((a) => a.controlId);

describe('bootstrap generated assessment objectives (TEST-AP-03)', () => {
  it('adds them for controls without own objectives; a re-run replaces them and keeps the user’s alters', async () => {
    await applyBootstrapPlans([], { profiles: [plan([plain('A'), withObjective('B')])] });
    let p = await storedProfile();
    expect(generatedIds(p.artifact)).toEqual(['A']);

    // The user adds their own alter for B.
    const repo = ArtifactRepository.forType<Profile>('profile');
    const edited = structuredClone(p.artifact);
    edited.modify!.alters!.push({
      controlId: 'B',
      adds: [{ position: 'ending', parts: [{ name: 'guidance', prose: 'ours' }] }],
    });
    await repo.update(p.uuid, edited);

    // Upstream A gained its own objective: the generated parts go, the user's alter on B stays.
    await applyBootstrapPlans([], { profiles: [plan([withObjective('A'), withObjective('B')])] });
    p = await storedProfile();
    expect(generatedIds(p.artifact)).toEqual([]);
    expect(p.artifact.modify!.alters!.map((a) => a.controlId)).toEqual(['B']);
  });

  it('BSI-style plans name the selected catalog controls', () => {
    const example = parseAssetWorkspaceJson(
      readFileSync(
        join(__dirname, '../../src/data/examples/community-institute-asset-workspace.json'),
        'utf-8',
      ),
    );
    const categoryRows = parseTargetObjectCategoriesCsv(
      readFileSync(join(__dirname, '../data/bsi/target_object_categories.csv'), 'utf-8'),
    );
    const { profiles } = generateBsi({
      ...example,
      categoryRows,
      catalog: excerptDoc.catalog as unknown as Catalog,
      ismsSystemName: 'ISMS',
    });
    expect(profiles.length).toBeGreaterThan(0);
    for (const pp of profiles)
      expect(pp.assessmentControls!.map((c) => c.id)).toEqual(pp.controlIds);
  });
});
