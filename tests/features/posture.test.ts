/**
 * Dashboard ring data (ADR-0076): what counts as implemented, open and failed without a POA&M per SSP; one segment per SSP
 * up to 24, else groups (overlapping, figures count each SSP once), "no group" and "others"; malformed group trees; speed.
 * Covers TEST-DASH-08.
 */
import { describe, it, expect } from 'vitest';
import { computeControlCoverage } from '@/features/dashboard/controlCoverage';
import type { AssessmentSspRow, AssessmentState } from '@/features/dashboard/assessmentState';
import { MAX_SEGMENTS, ringView, sspPostures, UNGROUPED, type SspPosture } from '@/features/dashboard/posture';
import type { StoredArtifact } from '@/data/db';
import { setSspGroupIds } from '@/data/sspGroupMembership';
import type { SspGroup } from '@/models/sspGroup';
import type { SystemSecurityPlan } from '@/models/ssp';

function ssp(uuid: string, statuses: (string | undefined)[], groups: string[] = []): StoredArtifact<SystemSecurityPlan> {
  const artifact = {
    uuid,
    metadata: { title: uuid.toUpperCase(), version: '1', oscalVersion: '1.2.3' },
    controlImplementation: {
      description: '',
      implementedRequirements: statuses.map((state, i) => ({
        uuid: `r${i}`,
        controlId: `C${i}`,
        byComponents: state ? [{ componentUuid: 'c', uuid: 'b', description: 'x', implementationStatus: { state } }] : [],
      })),
    },
  } as unknown as SystemSecurityPlan;
  setSspGroupIds(artifact, groups);
  return { uuid, type: 'systemSecurityPlan', origin: 'user', createdAt: '', updatedAt: '', artifact };
}

const row = (uuid: string, patch: Partial<AssessmentSspRow>): AssessmentSspRow => ({
  uuid,
  title: '',
  counts: { satisfied: 0, 'not-satisfied': 0, outdated: 0, never: 0 },
  total: 0,
  currentPercent: 0,
  lastAssessed: '',
  poam: { open: 0, overdue: 0 },
  documents: { results: [], poams: [] },
  ...patch,
});
const assessment = (...bySsp: AssessmentSspRow[]): AssessmentState => ({
  cutoff: '',
  totals: { satisfied: 0, 'not-satisfied': 0, outdated: 0, never: 0 },
  bySsp,
});

const posture = (uuid: string, patch: Partial<SspPosture> = {}): SspPosture => ({
  uuid,
  title: uuid,
  groups: [],
  implemented: 1,
  partly: 0,
  total: 2,
  assessed: 1,
  required: 4,
  open: 0,
  overdue: 0,
  unplanned: 0,
  ...patch,
});
const many = (n: number, patch: (i: number) => Partial<SspPosture> = () => ({})) =>
  Array.from({ length: n }, (_, i) => posture(`s${String(i).padStart(3, '0')}`, patch(i)));
const group = (uuid: string, parentGroupUuid?: string): SspGroup => ({ uuid, title: uuid, parentGroupUuid });

describe('One SSP', () => {
  it('only "implemented" is implemented; partial and alternative are partly; not applicable is left out', () => {
    const ssps = [ssp('a', ['implemented', 'partial', 'alternative', 'planned', 'not-applicable', undefined], ['g1', 'g2'])];
    const [a] = sspPostures(ssps, computeControlCoverage(ssps), assessment(row('a', { total: 6, counts: { satisfied: 2, 'not-satisfied': 1, outdated: 1, never: 2 } })));
    expect(a).toMatchObject({ title: 'A', groups: ['g1', 'g2'], implemented: 1, partly: 2, total: 5, assessed: 3, required: 6 });
  });

  it('failed controls without a POA&M are marked; with one, even a closed one, they are not', () => {
    const failed = { satisfied: 0, 'not-satisfied': 3, outdated: 0, never: 0 };
    const ssps = ['a', 'b', 'c'].map((u) => ssp(u, []));
    const states = assessment(
      row('a', { counts: failed }),
      row('b', { counts: failed, documents: { results: ['r'], poams: ['p'] } }),
      row('c', { counts: failed, documents: { results: ['r'], poams: ['p'] }, poam: { open: 3, overdue: 1 } }),
    );
    expect(sspPostures(ssps, computeControlCoverage(ssps), states).map((p) => [p.unplanned, p.open, p.overdue])).toEqual([[1, 0, 0], [0, 0, 0], [0, 3, 1]]);
  });
});

describe('Up to 24 SSPs', () => {
  it('one segment each, by name, whatever groups there are', () => {
    const view = ringView([posture('b', { groups: ['g'] }), posture('a'), posture('ä')], [group('g')]);
    expect(view.segments.map((s) => [s.kind, s.id])).toEqual([['ssp', 'a'], ['ssp', 'ä'], ['ssp', 'b']]);
    expect(ringView(many(MAX_SEGMENTS), [group('g')]).segments).toHaveLength(24);
  });

  it('adds up the figures', () => {
    const view = ringView([posture('a', { open: 2, overdue: 1 }), posture('b', { partly: 1, unplanned: 1 })], []);
    expect(view.figures).toEqual({ ssps: 2, implemented: 2, partly: 1, total: 4, assessed: 2, required: 8, open: 2, overdue: 1, unplanned: 1 });
  });

  it('nothing at all', () => {
    expect(ringView([], [group('g')])).toMatchObject({ segments: [], figures: { ssps: 0, total: 0 } });
  });
});

describe('More than 24 SSPs', () => {
  it('top-level groups with their subgroups, then the ones without a group; an SSP in two groups counts once in the figures', () => {
    const groups = [group('servers'), group('linux', 'servers'), group('all'), group('empty')];
    const ssps = many(30, (i) => ({ groups: i < 10 ? ['linux', 'all'] : i < 20 ? ['servers', 'linux'] : i < 25 ? ['all'] : [] }));
    const view = ringView(ssps, groups);
    expect(view.segments.map((s) => [s.kind, s.id, s.ssps])).toEqual([
      ['group', 'all', 15],
      ['group', 'servers', 20],
      ['group', UNGROUPED, 5],
    ]);
    expect(view.figures).toMatchObject({ ssps: 30, implemented: 30, total: 60 });
  });

  it('an opened group shows its SSPs, or its subgroups if there are too many', () => {
    const groups = [group('a'), group('a1', 'a'), group('a2', 'a'), group('b')];
    const ssps = many(40, (i) => ({ groups: [i < 15 ? 'a1' : i < 28 ? 'a2' : i < 30 ? 'a' : 'b'] }));
    expect(ringView(ssps, groups, 'b')).toMatchObject({ scope: { id: 'b', title: 'b' }, figures: { ssps: 10 } });
    expect(ringView(ssps, groups, 'b').segments.every((s) => s.kind === 'ssp')).toBe(true);
    expect(ringView(ssps, groups, 'a').segments.map((s) => [s.id, s.ssps])).toEqual([['a1', 15], ['a2', 13], [UNGROUPED, 2]]);
    // The two that are in "a" itself cannot be opened from there: that address means "in no group at all".
    expect(ringView(ssps, groups, 'a').segments.map((s) => s.opens)).toEqual([true, true, false]);
  });

  it('opens the SSPs without a group; an unknown group shows everything', () => {
    const ssps = many(30, (i) => ({ groups: i < 20 ? ['a'] : ['deleted'] }));
    expect(ringView(ssps, [group('a')], UNGROUPED).figures.ssps).toBe(10);
    expect(ringView(ssps, [group('a')], 'gone')).toMatchObject({ scope: null, figures: { ssps: 30 } });
  });

  it('without groups the 23 with the most overdue, then open items keep their segment', () => {
    const ssps = many(40, (i) => ({ overdue: i >= 38 ? 1 : 0, open: i >= 20 ? i : 0 }));
    const { segments } = ringView(ssps, []);
    expect(segments).toHaveLength(24);
    expect(segments.slice(0, 23).map((s) => s.id)).toEqual(ssps.slice(0, 3).concat(ssps.slice(20)).map((s) => s.uuid));
    expect(segments.at(-1)).toMatchObject({ kind: 'others', ssps: 17, opens: false, open: 0 });
  });

  it('too many groups: an SSP in several of the others counts once there', () => {
    const groups = Array.from({ length: 30 }, (_, i) => group(`g${String(i).padStart(2, '0')}`));
    const ssps = many(30, () => ({ groups: groups.map((g) => g.uuid) }));
    const { segments } = ringView(ssps, groups);
    expect(segments).toHaveLength(24);
    expect(segments.at(-1)).toMatchObject({ kind: 'others', ssps: 30, total: 60 });
  });

  it('one group with everything is opened at once', () => {
    const groups = [group('all'), group('x', 'all'), group('y', 'all')];
    const ssps = many(30, (i) => ({ groups: [i % 2 ? 'x' : 'y'] }));
    expect(ringView(ssps, groups).segments.map((s) => s.id)).toEqual(['x', 'y']);
  });

  it('survives groups that contain each other, and a parent that is gone', () => {
    const groups = [group('a', 'b'), group('b', 'a'), group('c', 'gone')];
    const ssps = many(30, (i) => ({ groups: [i < 10 ? 'a' : i < 20 ? 'b' : 'c'] }));
    // Nothing is above a and b: their SSPs must not vanish.
    const view = ringView(ssps, groups);
    expect(view.segments.map((s) => [s.id, s.ssps])).toEqual([['c', 10], [UNGROUPED, 20]]);
    expect(ringView(ssps, groups, 'a').figures.ssps).toBe(20);
  });
});

it('500 SSPs with 100 controls each and 50 groups take less than 100 ms', () => {
  const groups = Array.from({ length: 50 }, (_, i) => group(`g${i}`, i >= 10 ? `g${i % 10}` : undefined));
  const ssps = Array.from({ length: 500 }, (_, i) => ssp(`s${i}`, Array.from({ length: 100 }, () => 'implemented'), [`g${i % 50}`, `g${(i * 7) % 50}`]));
  const coverage = computeControlCoverage(ssps);
  const states = assessment(...ssps.map((s) => row(s.uuid, {})));
  const start = performance.now();
  const view = ringView(sspPostures(ssps, coverage, states), groups);
  expect(performance.now() - start).toBeLessThan(100);
  expect(view.segments).toHaveLength(10);
});
