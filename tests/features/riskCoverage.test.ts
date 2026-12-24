/**
 * Management Dashboard — Risk Coverage aggregation (ADR-0035, DASH-001): threat->control
 * reverse index across workspace catalogs, per-SSP (not global) bucket reduction
 * (unmapped/uncovered/partial/baseline/full), and workspace averages (sum-across-SSPs /
 * SSP-count).
 * Covers TEST-DASH-01.
 */
import { describe, it, expect } from 'vitest';
import { computeRiskCoverage, RISK_BUCKETS } from '@/features/dashboard/riskCoverage';
import type { SspRequirements } from '@/data/sspRequirements';
import type { StoredArtifact } from '@/data/db';
import type { Catalog } from '@/models/catalog';
import type { Control } from '@/models/control';
import type { SystemSecurityPlan, SspImplementedRequirement, ByComponent } from '@/models/ssp';
import type { ThreatCatalogEntry } from '@/models/threatCatalog';

function control(id: string, secLevel: string | undefined, threats: string | undefined): Control {
  const props = [];
  if (secLevel !== undefined) props.push({ name: 'sec_level', value: secLevel });
  if (threats !== undefined) props.push({ name: 'threats', value: threats });
  return { id, title: id, props };
}

function catalog(uuid: string, controls: Control[]): StoredArtifact<Catalog> {
  return {
    uuid,
    type: 'catalog',
    origin: 'user',
    createdAt: '',
    updatedAt: '',
    artifact: { uuid, metadata: { title: 'Catalog', version: '1.0.0', oscalVersion: '1.2.2' }, controls } as Catalog,
  };
}

function bc(status: string): ByComponent {
  return { componentUuid: 'c1', uuid: `bc-${Math.random()}`, description: '', implementationStatus: { state: status } };
}

function requirement(controlId: string, status: string): SspImplementedRequirement {
  return { uuid: `req-${controlId}`, controlId, byComponents: [bc(status)] };
}

function ssp(uuid: string, title: string, requirements: SspImplementedRequirement[]): StoredArtifact<SystemSecurityPlan> {
  return {
    uuid,
    type: 'systemSecurityPlan',
    origin: 'user',
    createdAt: '',
    updatedAt: '',
    artifact: {
      uuid,
      metadata: { title, version: '1.0.0', oscalVersion: '1.2.2' },
      controlImplementation: { description: '', implementedRequirements: requirements },
    } as SystemSecurityPlan,
  };
}

function threat(id: string): ThreatCatalogEntry {
  return { id, title: id, definition: '', uuid: id };
}

describe('computeRiskCoverage — per-SSP bucketing', () => {
  const catalogs = [
    catalog('cat-1', [
      control('C1', 'normal-SdT', 'T1, T2'),
      control('C2', 'erhöht', 'T1'),
      control('C3', 'normal-SdT', 'T3'),
      control('C4', 'normal-SdT', undefined), // untagged control, irrelevant to any threat
    ]),
  ];
  const threats = [threat('T1'), threat('T2'), threat('T3'), threat('T4')]; // T4 tagged by nobody

  it('buckets the SAME threat differently per SSP — proves this is not a global "OK anywhere" check', () => {
    const sspA = ssp('ssp-a', 'SSP A', [requirement('C1', 'implemented'), requirement('C2', 'planned')]);
    const sspB = ssp('ssp-b', 'SSP B', [
      requirement('C1', 'planned'),
      requirement('C2', 'implemented'),
      requirement('C3', 'implemented'),
    ]);

    const summary = computeRiskCoverage(threats, catalogs, [sspA, sspB]);
    const rowA = summary.bySsp.find((r) => r.uuid === 'ssp-a')!;
    const rowB = summary.bySsp.find((r) => r.uuid === 'ssp-b')!;

    // T1: SSP A has C1(normal) ok, C2(erhöht) not ok -> all-normal-ok -> baseline.
    //     SSP B has C1(normal) not ok, C2(erhöht) ok -> some ok, not baseline -> partial.
    expect(rowA.counts.baseline).toBe(1);
    expect(rowB.counts.partial).toBe(1);

    // T2: SSP A has C1 ok, only tagged control -> full. SSP B has C1 not ok -> uncovered.
    expect(rowA.counts.full).toBe(1); // T2
    expect(rowB.counts.uncovered).toBe(1); // T2
  });

  it('gives each SSP the exact expected bucket distribution', () => {
    const sspA = ssp('ssp-a', 'SSP A', [requirement('C1', 'implemented'), requirement('C2', 'planned')]);
    const sspB = ssp('ssp-b', 'SSP B', [
      requirement('C1', 'planned'),
      requirement('C2', 'implemented'),
      requirement('C3', 'implemented'),
    ]);

    const summary = computeRiskCoverage(threats, catalogs, [sspA, sspB]);
    const rowA = summary.bySsp.find((r) => r.uuid === 'ssp-a')!;
    const rowB = summary.bySsp.find((r) => r.uuid === 'ssp-b')!;

    // SSP A: T1=baseline, T2=full, T3=unmapped (it does not have to meet C3, ADR-0098 §5), T4=unmapped.
    expect(rowA.counts).toEqual({ unmapped: 2, uncovered: 0, partial: 0, baseline: 1, full: 1 });
    expect(rowA.total).toBe(4);

    // SSP B: T1=partial, T2=uncovered, T3=full, T4=unmapped.
    expect(rowB.counts).toEqual({ unmapped: 1, uncovered: 1, partial: 1, baseline: 0, full: 1 });
    expect(rowB.total).toBe(4);
  });

  it('averages workspace totals as sum-across-SSPs / SSP-count, not a raw sum', () => {
    const sspA = ssp('ssp-a', 'SSP A', [requirement('C1', 'implemented'), requirement('C2', 'planned')]);
    const sspB = ssp('ssp-b', 'SSP B', [
      requirement('C1', 'planned'),
      requirement('C2', 'implemented'),
      requirement('C3', 'implemented'),
    ]);

    const summary = computeRiskCoverage(threats, catalogs, [sspA, sspB]);
    // unmapped: 2 (A) + 1 (B) = 3 / 2 = 1.5.
    expect(summary.workspaceAverages.unmapped).toBe(1.5);
    // baseline: 1 (A) + 0 (B) = 1 / 2 SSPs = 0.5.
    expect(summary.workspaceAverages.baseline).toBe(0.5);
    // partial: 0 (A) + 1 (B) = 1 / 2 = 0.5.
    expect(summary.workspaceAverages.partial).toBe(0.5);
    // full: 1 (A) + 1 (B) = 2 / 2 = 1.
    expect(summary.workspaceAverages.full).toBe(1);
    // uncovered: 0 (A) + 1 (B) = 1 / 2 = 0.5.
    expect(summary.workspaceAverages.uncovered).toBe(0.5);
  });

  it('does not divide by zero when there are no SSPs — all averages are zero', () => {
    const summary = computeRiskCoverage(threats, catalogs, []);
    expect(summary.bySsp).toEqual([]);
    for (const bucket of RISK_BUCKETS) {
      expect(summary.workspaceAverages[bucket]).toBe(0);
    }
  });
});

describe('computeRiskCoverage — baseline requires at least one normal-SdT tagged control', () => {
  it('does not vacuously grant baseline to a threat with only erhöht-level tagged controls', () => {
    const catalogs = [catalog('cat-1', [control('C1', 'erhöht', 'T1')])];
    const threats = [threat('T1')];

    const notOk = computeRiskCoverage(threats, catalogs, [ssp('ssp-a', 'A', [requirement('C1', 'planned')])]);
    // No normal-SdT tagged controls at all -> baseline unreachable; zero ok controls -> uncovered.
    expect(notOk.bySsp[0]!.counts.baseline).toBe(0);
    expect(notOk.bySsp[0]!.counts.uncovered).toBe(1);

    const ok = computeRiskCoverage(threats, catalogs, [ssp('ssp-a', 'A', [requirement('C1', 'implemented')])]);
    // 100% of tagged controls ok -> full (not baseline, since "full" is checked first).
    expect(ok.bySsp[0]!.counts.full).toBe(1);
    expect(ok.bySsp[0]!.counts.baseline).toBe(0);
  });
});

describe('computeRiskCoverage — withdrawn controls (ADR-0055 §5)', () => {
  it('are no requirement: they neither cover a threat nor leave it open', () => {
    const withdrawn = control('C2', 'normal-SdT', 'T1, T2');
    withdrawn.props!.push({ name: 'status', value: 'withdrawn' });
    const summary = computeRiskCoverage(
      [threat('T1'), threat('T2')],
      [catalog('cat-1', [control('C1', 'normal-SdT', 'T1'), withdrawn])],
      [ssp('ssp-a', 'SSP A', [requirement('C1', 'implemented')])],
    );
    expect(summary.bySsp[0]!.counts).toMatchObject({ full: 1, unmapped: 1, partial: 0 });
  });
});

describe('computeRiskCoverage — by threat (ADR-0035 §4a)', () => {
  const second = catalog('cat-2', [control('C1', 'normal-SdT', 'T1'), control('D1', undefined, 'T10')]);
  const gone: Control = { id: 'W', title: 'W', props: [{ name: 'threats', value: 'T4' }, { name: 'status', value: 'withdrawn' }] };
  const catalogs = [catalog('cat-1', [control('C1', 'normal-SdT', 'T1, T2'), control('C2', 'erhöht', 'T1'), control('C3', 'normal-SdT', 'T3'), gone]), second];
  const threats = ['T1', 'T2', 'T10', 'T3', 'T4'].map(threat);
  const ssps = [
    ssp('a', 'A', [requirement('C1', 'implemented')]),
    ssp('b', 'B', [requirement('C1', 'implemented'), requirement('C2', 'implemented')]),
  ];
  const { byThreat } = computeRiskCoverage(threats, catalogs, ssps);
  const row = (id: string) => byThreat.find((r) => r.id === id)!;

  it('counts the SSPs in each state', () => {
    expect(row('T1').ssps).toEqual({ unmapped: 0, uncovered: 0, partial: 0, baseline: 0, full: 2 });
    expect(row('T3').ssps).toEqual({ unmapped: 2, uncovered: 0, partial: 0, baseline: 0, full: 0 });
  });

  it('names the SSPs behind each number', () => {
    expect(row('T1').systems.full).toEqual([{ uuid: 'a', title: 'A' }, { uuid: 'b', title: 'B' }]);
    expect(row('T1').systems.baseline).toEqual([]);
    for (const { ssps: counts, systems } of byThreat) for (const b of RISK_BUCKETS) expect(systems[b]).toHaveLength(counts[b]);
  });

  it('counts each control once and names every catalog that has one', () => {
    expect(row('T1').controls).toBe(2);
    expect(row('T1').catalogs.map((c) => c.uuid)).toEqual(['cat-1', 'cat-2']);
    expect(row('T2').catalogs.map((c) => c.uuid)).toEqual(['cat-1']);
  });

  it('has no control and no catalog for a threat only a withdrawn control names', () => {
    expect(row('T4')).toMatchObject({ controls: 0, catalogs: [], ssps: { unmapped: 2 } });
  });

  it('lists the worst first, then in the order of BSI, and at the end what no control names', () => {
    const open = computeRiskCoverage(threats, catalogs, [...ssps, ssp('c', 'C', [requirement('C3', 'planned'), requirement('D1', 'planned')])]).byThreat;
    expect(open.map((r) => r.id)).toEqual(['T3', 'T10', 'T1', 'T2', 'T4']);
    const shuffled = computeRiskCoverage([...threats].reverse(), catalogs, ssps).byThreat;
    expect(shuffled.map((r) => r.id)).toEqual(byThreat.map((r) => r.id));
  });

  it('is fast for 47 threats, 1,000 controls and 100 SSPs', () => {
    const many = Array.from({ length: 1000 }, (_, i) => control(`C${i}`, 'normal-SdT', `T${i % 47}, T${(i + 7) % 47}`));
    const all = Array.from({ length: 100 }, (_, i) => ssp(`s${i}`, `S${i}`, many.slice(0, i * 10).map((c) => requirement(c.id, 'implemented'))));
    const start = performance.now();
    computeRiskCoverage(Array.from({ length: 47 }, (_, i) => threat(`T${i}`)), [catalog('c', many)], all);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

describe('only what the SSP has to meet counts (ADR-0098 §5)', () => {
  const catalogs = [catalog('cat-1', [control('C1', 'normal-SdT', 'T1'), control('C2', 'normal-SdT', 'T1'), control('N1', undefined, undefined)])];
  const threats = [threat('T1')];
  const own = (patch: Partial<SspRequirements>): SspRequirements => ({
    resolve: () => ({ state: 'required' }),
    isRequired: () => true,
    isAdditional: () => false,
    statusOf: () => 'unspecified',
    missing: [],
    missingCounted: [],
    ...patch,
  });
  const buckets = (statuses: Record<string, string>, requirements?: SspRequirements, failed?: (ssp: string, id: string) => boolean) =>
    computeRiskCoverage(threats, catalogs, [ssp('a', 'A', Object.entries(statuses).map(([id, s]) => requirement(id, s)))], () => requirements, failed).bySsp[0]!.counts;

  it('a system that meets all it has to meet is fully covered', () => {
    expect(buckets({ C1: 'implemented' }).full).toBe(1);
  });
  it('a control of the baseline the SSP lacks stays open', () => {
    expect(buckets({ C1: 'implemented' }, own({ missing: [control('C2', 'normal-SdT', 'T1')] })).partial).toBe(1);
  });
  it('one that is no requirement any more does not count', () => {
    expect(buckets({ C1: 'implemented', C2: 'planned' }, own({ isRequired: (id) => id !== 'C2' })).full).toBe(1);
  });
  it('what failed the last audit is not met, whatever the SSP says', () => {
    expect(buckets({ C1: 'implemented', C2: 'implemented' }, undefined, (_, id) => id === 'C2').partial).toBe(1);
  });
  it('an SSP without any threat is left out of the average', () => {
    const { workspaceAverages, withoutThreats } = computeRiskCoverage(threats, catalogs, [ssp('a', 'A', [requirement('C1', 'implemented')]), ssp('n', 'NIST', [requirement('N1', 'implemented')])]);
    expect(workspaceAverages).toMatchObject({ full: 1, unmapped: 0 });
    expect(withoutThreats).toBe(1);
  });
});

describe('computeRiskCoverage — a control named by its alt-identifier (ADR-0021, ADR-0035 §2)', () => {
  const uuid = 'AAAAAAAA-0000-4000-8000-000000000001';
  const known = control('C1', 'normal-SdT', 'T1');
  known.props!.push({ name: 'alt-identifier', value: uuid });
  const bucketOf = (...requirements: SspImplementedRequirement[]) => {
    const { counts } = computeRiskCoverage([threat('T1')], [catalog('cat-1', [known])], [ssp('a', 'A', requirements)]).bySsp[0]!;
    return RISK_BUCKETS.find((b) => counts[b] === 1);
  };

  it('counts like one named by its id, whatever the case', () => {
    expect(bucketOf(requirement('C1', 'implemented'))).toBe('full');
    expect(bucketOf(requirement(`_${uuid}`, 'implemented'))).toBe('full');
    expect(bucketOf(requirement(`_${uuid.toLowerCase()}`, 'implemented'))).toBe('full');
  });

  it('is open when it is only planned, and not in question when the uuid is that of another control', () => {
    expect(bucketOf(requirement(`_${uuid}`, 'planned'))).toBe('uncovered');
    expect(bucketOf(requirement('_aaaaaaaa-0000-4000-8000-000000000002', 'implemented'))).toBe('unmapped');
  });
});
