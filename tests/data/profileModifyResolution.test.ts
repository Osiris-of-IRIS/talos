/**
 * Resolution applies each profile's modify (ADR-0050 §1): a profile-sourced import is resolved and
 * tailored first, then the importing profile's own modify wins; the untailored selection and this
 * profile's own diagnostics are returned too; stored catalog controls are never mutated. SSP and
 * component-definition lookups resolve through their import profile / source first (§5).
 * Decision IDs: ADR-0050, ADR-0032, ADR-0016. Covers TEST-MODIFY-02.
 */
import { describe, it, expect } from 'vitest';
import { resolveProfileEffectiveControls } from '@/data/profileImportResolution';
import { buildCatalogIndex, resolveControlScoped } from '@/data/catalogResolution';
import type { StoredArtifact } from '@/data/db';
import type { Catalog } from '@/models/catalog';
import type { Profile } from '@/models/profile';

function stored<T>(uuid: string, type: StoredArtifact<T>['type'], artifact: T): StoredArtifact<T> {
  return { uuid, type, origin: 'user', createdAt: '', updatedAt: '', artifact };
}

const catalogUuid = 'cccccccc-0000-4000-8000-000000000001';
const catalogArtifact: Catalog = {
  uuid: catalogUuid,
  metadata: { title: 'Cat', version: '1', oscalVersion: '1.2.3' },
  controls: [
    {
      id: 'ac-1',
      title: 'Policy',
      params: [{ id: 'ac-1_prm_1', label: 'Frequency' }],
      parts: [
        { id: 'ac-1_smt', name: 'statement', prose: 'Review {{ insert: param, ac-1_prm_1 }}.' },
        { id: 'ac-1_gdn', name: 'guidance', prose: 'Guidance.' },
      ],
    },
    { id: 'ac-2', title: 'Accounts' },
  ],
} as Catalog;
const catalog = stored(catalogUuid, 'catalog', catalogArtifact);

const base = stored('aaaaaaaa-0000-4000-8000-000000000001', 'profile', {
  uuid: 'aaaaaaaa-0000-4000-8000-000000000001',
  metadata: { title: 'Base', version: '1', oscalVersion: '1.2.3' },
  imports: [{ href: `#${catalogUuid}`, includeAll: {} }],
  modify: {
    setParameters: [{ paramId: 'ac-1_prm_1', values: ['monthly'] }],
    alters: [
      {
        controlId: 'ac-1',
        adds: [{ position: 'ending', parts: [{ name: 'base-note', prose: 'From base.' }] }],
      },
    ],
  },
} as Profile);

const top = stored('bbbbbbbb-0000-4000-8000-000000000001', 'profile', {
  uuid: 'bbbbbbbb-0000-4000-8000-000000000001',
  metadata: { title: 'Top', version: '1', oscalVersion: '1.2.3' },
  imports: [{ href: `#${base.uuid}`, includeAll: {} }],
  modify: {
    setParameters: [{ paramId: 'ac-1_prm_1', values: ['weekly'] }],
    alters: [
      { controlId: 'ac-1', removes: [{ byName: 'guidance' }] },
      { controlId: 'gone-1', removes: [{ byName: 'x' }] },
    ],
  },
} as Profile);

describe('resolveProfileEffectiveControls applies modify', () => {
  it('tailors the selected controls with the profile own modify', () => {
    const r = resolveProfileEffectiveControls(base.artifact, [catalog], []);
    const c = r.controlsById.get('ac-1')!;
    expect(c.params![0]!.values).toEqual(['monthly']);
    expect(c.parts!.map((p) => p.name)).toEqual(['statement', 'guidance', 'base-note']);
    expect(r.untailoredControlsById.get('ac-1')!.params![0]!.values).toBeUndefined();
  });

  it('resolves an imported profile (with its modify) first; the importing profile wins', () => {
    const r = resolveProfileEffectiveControls(top.artifact, [catalog], [base]);
    const c = r.controlsById.get('ac-1')!;
    expect(c.params![0]!.values).toEqual(['weekly']);
    expect(c.parts!.map((p) => p.name)).toEqual(['statement', 'base-note']);
    // The untailored set is "before this profile's own modify": the base profile's result.
    expect(r.untailoredControlsById.get('ac-1')!.params![0]!.values).toEqual(['monthly']);
  });

  it('returns only this profile own diagnostics', () => {
    const r = resolveProfileEffectiveControls(top.artifact, [catalog], [base]);
    expect(r.diagnostics).toEqual([{ code: 'alter-control-unmatched', controlId: 'gone-1' }]);
  });

  it('never mutates the stored catalog', () => {
    const before = structuredClone(catalogArtifact);
    resolveProfileEffectiveControls(top.artifact, [catalog], [base]);
    expect(catalogArtifact).toEqual(before);
  });
});

describe('resolveControlScoped (SSP / component-definition lookups)', () => {
  const profileEntries = [base, top].map((p) => ({
    uuid: p.uuid,
    title: p.artifact.metadata.title,
    controlsById: resolveProfileEffectiveControls(p.artifact, [catalog], [base, top]).controlsById,
  }));
  const index = buildCatalogIndex([catalog], profileEntries);

  it('resolves through the source (import profile) first, via a back-matter resource', () => {
    const backMatter = { resources: [{ uuid: 'r-1', documentIds: [{ identifier: top.uuid }] }] };
    const r = resolveControlScoped(index, '#r-1', 'ac-1', backMatter);
    expect(r?.control.params![0]!.values).toEqual(['weekly']);
    expect(r?.catalogUuid).toBe(top.uuid);
  });

  it('falls back to any catalog when the source does not resolve or lacks the control', () => {
    expect(
      resolveControlScoped(index, '#unknown', 'ac-1')?.control.params![0]!.values,
    ).toBeUndefined();
    expect(resolveControlScoped(index, undefined, 'ac-2')?.control.title).toBe('Accounts');
  });
});
