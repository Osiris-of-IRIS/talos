/**
 * What an SSP has to meet (ADR-0098): controls of its baseline it lacks, and controls above the level it needs. A profile that is
 * not there, or whose catalog is not, must not look complete. And how the figures use it.
 * Decision IDs: ADR-0001, ADR-0098, ADR-0055. Covers TEST-SSPREQ-01.
 */
import { describe, expect, it } from 'vitest';
import { buildWorkspaceIndex } from '@/data/workspaceIndex';
import { sspRequirements } from '@/data/sspRequirements';
import { computeControlCoverage, implementationShare } from '@/features/dashboard/controlCoverage';
import { computeAssessmentState } from '@/features/dashboard/assessmentState';
import { isAdditional, isHighNeed } from '@/models/protectionNeed';
import type { StoredArtifact } from '@/data/db';
import type { Catalog } from '@/models/catalog';
import type { Control } from '@/models/control';
import type { Profile } from '@/models/profile';
import type { SystemSecurityPlan } from '@/models/ssp';

const CATALOG = 'cccccccc-0000-4000-8000-000000000001';
const PROFILE = 'bbbbbbbb-0000-4000-8000-000000000001';
const metadata = (title: string) => ({ title, version: '1', oscalVersion: '1.2.3' });
const record = <T,>(type: StoredArtifact['type'], uuid: string, artifact: unknown) => ({ uuid, type, origin: 'user', createdAt: '', updatedAt: '', artifact }) as StoredArtifact<T>;

function control(id: string, level?: string, verb = 'SOLLTE'): Control {
  return {
    id,
    title: id,
    props: level ? [{ name: 'sec_level', value: level }] : [],
    parts: [{ id: `${id}_smt`, name: 'statement', prose: id, props: [{ name: 'modal_verb', value: verb }] }],
  };
}
const withdrawn: Control = { ...control('GONE', 'normal-SdT'), props: [{ name: 'status', value: 'withdrawn' }] };
const catalog = record<Catalog>('catalog', CATALOG, {
  uuid: CATALOG,
  metadata: metadata('C'),
  controls: [control('N1', 'normal-SdT', 'MUSS'), control('N2', 'normal-SdT'), control('K1', 'erhöht', 'KANN'), control('S1', 'erhöht'), control('X1'), withdrawn, control('NOT-IN-PROFILE', 'normal-SdT')],
});
const profile = record<Profile>('profile', PROFILE, {
  uuid: PROFILE,
  metadata: metadata('P'),
  imports: [{ href: `#${CATALOG}`, includeControls: [{ withIds: ['N1', 'N2', 'K1', 'S1', 'X1', 'GONE'] }] }],
});

function ssp(statuses: Record<string, string>, need?: string, href = `#${PROFILE}`) {
  return record<SystemSecurityPlan>('systemSecurityPlan', 'aaaaaaaa-0000-4000-8000-000000000001', {
    uuid: 'aaaaaaaa-0000-4000-8000-000000000001',
    metadata: metadata('S'),
    importProfile: { href },
    systemCharacteristics: { securitySensitivityLevel: need },
    systemImplementation: { components: [] },
    controlImplementation: {
      description: '',
      implementedRequirements: Object.entries(statuses).map(([controlId, state]) => ({
        uuid: controlId,
        controlId,
        byComponents: state ? [{ uuid: `b-${controlId}`, componentUuid: 'c', description: 'x', implementationStatus: { state } }] : [],
      })),
    },
  });
}
const index = buildWorkspaceIndex([catalog], [profile]);
const ids = (controls: readonly Control[]) => controls.map((c) => c.id);
const row = (s: StoredArtifact<SystemSecurityPlan>) => computeControlCoverage([s], () => true, () => sspRequirements(index, s.artifact)).bySsp[0]!;

describe('what the baseline asks for and the SSP lacks', () => {
  it('names it, without withdrawn controls and those the profile leaves out', () => {
    expect(ids(sspRequirements(index, ssp({ N1: 'implemented', X1: '' }).artifact).missing)).toEqual(['N2', 'K1', 'S1']);
    expect(sspRequirements(index, ssp({ N1: '', N2: '', K1: '', S1: '', X1: '' }).artifact).missing).toEqual([]);
  });

  it('claims nothing without a baseline or without its catalog', () => {
    expect(sspRequirements(index, ssp({}, undefined, '').artifact).missing).toEqual([]);
    expect(sspRequirements(index, ssp({}, undefined, '#nowhere').artifact).missing).toEqual([]);
    expect(sspRequirements(buildWorkspaceIndex([], [profile]), ssp({}).artifact).missing).toEqual([]);
    expect(sspRequirements(null, ssp({}).artifact).missing).toEqual([]);
  });

  it('counts as open: removing a control does not improve the figure', () => {
    const before = row(ssp({ N1: 'implemented', N2: 'planned', K1: '', S1: '', X1: '' }));
    const after = row(ssp({ N1: 'implemented', K1: '', S1: '', X1: '' }));
    expect(implementationShare(before)).toMatchObject({ implemented: 1, total: 3 });
    expect(implementationShare(after)).toMatchObject({ implemented: 1, total: 3 });
    expect(after).toMatchObject({ missing: 1, counts: { unspecified: 2 } });
  });

  it('was never assessed', () => {
    const s = ssp({ N1: '' });
    const state = computeAssessmentState({ ssps: [s], isRequired: () => true, requirementsOf: () => sspRequirements(index, s.artifact), results: [], plans: [], poams: [], months: 12, today: '2026-12-24' });
    expect(state.totals).toMatchObject({ never: 3 });
    expect(state.bySsp[0]!.total).toBe(3);
  });
});

describe('controls above the level a system needs (BSI 300-1, 3.4.2)', () => {
  it('knows the need: only what is known as normal is normal', () => {
    expect([undefined, '', 'normal', ' Normal ', 'low'].some(isHighNeed)).toBe(false);
    expect(['hoch', 'sehr hoch', 'erhöht', 'high', 'Kategorie 3'].every(isHighNeed)).toBe(true);
  });

  it.each<[string, Control, boolean, boolean]>([
    ['normal-SdT, also as KANN', control('a', 'normal-SdT', 'KANN'), false, false],
    ['erhöht and KANN', control('a', 'erhöht', 'KANN'), true, true],
    ['erhöht and SOLLTE', control('a', 'erhöht', 'SOLLTE'), true, false],
    ['no level (NIST, ISO)', control('a'), false, false],
  ])('%s', (_, c, normalNeed, highNeed) => {
    expect(isAdditional(c, false)).toBe(normalNeed);
    expect(isAdditional(c, true)).toBe(highNeed);
  });

  it('they have a figure of their own', () => {
    const all = { N1: 'implemented', N2: 'implemented', X1: 'implemented', K1: 'implemented', S1: 'planned' };
    expect(row(ssp(all))).toMatchObject({ total: 3, counts: { implemented: 3, planned: 0 }, additional: { implemented: 1, total: 2 } });
    expect(row(ssp(all, 'hoch'))).toMatchObject({ total: 4, counts: { implemented: 3, planned: 1 }, additional: { implemented: 1, total: 1 } });
  });

  it('a lacking one is named, but not counted as open', () => {
    expect(row(ssp({ N1: '', N2: '', X1: '' }))).toMatchObject({ total: 3, missing: 0 });
  });
});
