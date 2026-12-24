/**
 * Management Dashboard — Control Coverage aggregation (ADR-0034, DASH-002): per-control
 * worst-status-wins reduction over by-component `implementation-status` (native field, ADR-0023/ADR-0044), the
 * `not-applicable` special-casing, the `unspecified` bucket, and workspace + per-SSP totals.
 * Covers TEST-DASH-02.
 */
import { describe, it, expect } from 'vitest';
import { computeControlCoverage } from '@/features/dashboard/controlCoverage';
import { CONTROL_STATUSES, controlStatus } from '@/models/implementationStatus';
import type { StoredArtifact } from '@/data/db';
import type { SystemSecurityPlan, SspImplementedRequirement, ByComponent } from '@/models/ssp';

function bc(status?: string): ByComponent {
  return {
    componentUuid: 'comp-1',
    uuid: `bc-${Math.random()}`,
    description: status === 'not-applicable' ? 'There is none.' : '',
    ...(status !== undefined ? { implementationStatus: { state: status } } : {}),
  };
}

function requirement(controlId: string, byComponents: ByComponent[]): SspImplementedRequirement {
  return { uuid: `req-${controlId}`, controlId, byComponents };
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

describe('controlStatus', () => {
  it('buckets a control with no by-components as unspecified', () => {
    expect(controlStatus(requirement('C-1', []))).toBe('unspecified');
  });

  it('buckets a control whose by-components have no implementation-status as unspecified', () => {
    expect(controlStatus(requirement('C-1', [bc(undefined), bc(undefined)]))).toBe('unspecified');
  });

  it('buckets a control where every by-component is not-applicable as not-applicable', () => {
    expect(controlStatus(requirement('C-1', [bc('not-applicable'), bc('not-applicable')]))).toBe('not-applicable');
  });

  it('drops not-applicable entries when another real status is present', () => {
    expect(controlStatus(requirement('C-1', [bc('not-applicable'), bc('planned')]))).toBe('planned');
  });

  it('picks the least-complete status when statuses are mixed (implemented + partial -> partial)', () => {
    expect(controlStatus(requirement('C-1', [bc('implemented'), bc('partial')]))).toBe('partial');
  });

  it('ranks planned as worse than alternative', () => {
    expect(controlStatus(requirement('C-1', [bc('alternative'), bc('planned')]))).toBe('planned');
  });

  it('ranks alternative as worse than partial', () => {
    expect(controlStatus(requirement('C-1', [bc('alternative'), bc('partial')]))).toBe('alternative');
  });

  it('buckets a fully-implemented control as implemented', () => {
    expect(controlStatus(requirement('C-1', [bc('implemented'), bc('implemented')]))).toBe('implemented');
  });

  it('treats an unrecognized status value as if it were absent', () => {
    expect(controlStatus(requirement('C-1', [bc('bogus-status')]))).toBe('unspecified');
  });
});

describe('computeControlCoverage', () => {
  it('returns a zeroed summary for an empty workspace', () => {
    const summary = computeControlCoverage([]);
    expect(summary.bySsp).toEqual([]);
    for (const bucket of CONTROL_STATUSES) {
      expect(summary.workspaceTotals[bucket]).toBe(0);
    }
  });

  it('aggregates one row per SSP with its own counts and total', () => {
    const sspA = ssp('ssp-a', 'SSP A', [
      requirement('C-1', [bc('implemented')]),
      requirement('C-2', [bc('planned')]),
    ]);
    const sspB = ssp('ssp-b', 'SSP B', [requirement('C-3', [])]);

    const summary = computeControlCoverage([sspA, sspB]);
    expect(summary.bySsp).toHaveLength(2);

    const rowA = summary.bySsp.find((r) => r.uuid === 'ssp-a');
    expect(rowA?.title).toBe('SSP A');
    expect(rowA?.counts.implemented).toBe(1);
    expect(rowA?.counts.planned).toBe(1);
    expect(rowA?.total).toBe(2);

    const rowB = summary.bySsp.find((r) => r.uuid === 'ssp-b');
    expect(rowB?.counts.unspecified).toBe(1);
    expect(rowB?.total).toBe(1);
  });

  it('sums workspace totals across every SSP', () => {
    const sspA = ssp('ssp-a', 'SSP A', [requirement('C-1', [bc('implemented')])]);
    const sspB = ssp('ssp-b', 'SSP B', [requirement('C-2', [bc('implemented')]), requirement('C-3', [bc('planned')])]);

    const summary = computeControlCoverage([sspA, sspB]);
    expect(summary.workspaceTotals.implemented).toBe(2);
    expect(summary.workspaceTotals.planned).toBe(1);
    expect(Object.values(summary.workspaceTotals).reduce((a, b) => a + b, 0)).toBe(3);
  });
});

describe('computeControlCoverage — requirements that no longer apply (ADR-0055 §5)', () => {
  it('leaves them out of every count and reports how many', () => {
    const a = ssp('a', 'A', [requirement('C-1', [bc('implemented')]), requirement('GONE', [bc('planned')])]);
    const summary = computeControlCoverage([a], (_record, r) => r.controlId !== 'GONE');
    expect(summary.workspaceTotals).toMatchObject({ implemented: 1, planned: 0 });
    expect(summary.bySsp[0]!.total).toBe(1);
    expect(summary.notRequired).toBe(1);
    expect(computeControlCoverage([a]).notRequired).toBe(0);
  });
});
