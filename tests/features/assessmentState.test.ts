/**
 * Dashboard Assessment State (ADR-0060, ticket #11d; PO Q5 2026-12-20): per SSP, each still-required
 * control falls in one bucket by its latest finding across all results of that SSP (results → plan →
 * SSP): satisfied or not satisfied when that finding is at most N months old (setting), outdated
 * when older, never assessed without one. Plus the SSP's open and overdue POA&M items. N months back
 * is a calendar rule clamped to the month's end.
 * Covers TEST-DASH-03.
 */
import { describe, it, expect } from 'vitest';
import { computeAssessmentState } from '@/features/dashboard/assessmentState';
import { monthsBefore } from '@/models/day';
import { createAssessmentResults, withResultRow } from '@/data/assessmentResultsGeneration';
import { createPoam } from '@/data/poamGeneration';
import { withPoamRow } from '@/data/poamRows';
import { withEditedRow } from '@/data/assessmentPlanGeneration';
import { ensureArtifactResource } from '@/models/backMatter';
import { OSCAL_AUTHORING_VERSION } from '@/models/oscalBase';
import type { StoredArtifact } from '@/data/db';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { AssessmentResults } from '@/models/assessmentResults';
import type { SystemSecurityPlan } from '@/models/ssp';

const rec = <T,>(type: StoredArtifact['type'], uuid: string, artifact: T) =>
  ({ uuid, type, origin: 'user', createdAt: '', updatedAt: '', artifact }) as StoredArtifact<T>;
const md = (title: string) => ({ title, version: '1', oscalVersion: OSCAL_AUTHORING_VERSION, lastModified: '2026-12-21T10:00:00Z' });

function ssp(uuid: string, title: string, controls: string[]) {
  return rec<SystemSecurityPlan>('systemSecurityPlan', uuid, {
    uuid,
    metadata: md(title),
    importProfile: { href: '#x' },
    systemCharacteristics: {
      systemIds: [{ id: uuid }], systemName: title, description: 'x',
      systemInformation: { informationTypes: [{ title: 'x', description: 'x' }] },
      status: { state: 'operational' }, authorizationBoundary: { description: 'x' },
    },
    systemImplementation: { components: [] },
    controlImplementation: { description: 'x', implementedRequirements: controls.map((controlId) => ({ uuid: crypto.randomUUID(), controlId })) },
  });
}

function plan(sspRecord: StoredArtifact<SystemSecurityPlan>, controls: string[]) {
  let p: AssessmentPlan = {
    uuid: crypto.randomUUID(),
    metadata: md('Plan'),
    importSsp: { href: '' },
    reviewedControls: { controlSelections: [{ includeControls: controls.map((controlId) => ({ controlId })) }] },
  };
  for (const c of controls) p = withEditedRow(p, c, { objective: c, methods: ['EXAMINE'] });
  p.importSsp.href = `#${ensureArtifactResource(p, sspRecord.uuid, sspRecord.artifact.metadata.title)}`;
  return rec<AssessmentPlan>('assessmentPlan', p.uuid, p);
}

function results(planRecord: StoredArtifact<AssessmentPlan>, outcomes: Record<string, ['satisfied' | 'not-satisfied', string]>) {
  let ar = createAssessmentResults({ plan: planRecord, title: 'R' });
  for (const [c, [state, date]] of Object.entries(outcomes)) ar = withResultRow(ar, c, { state, evidence: '', evidenceHref: '', date, title: c });
  return rec<AssessmentResults>('assessmentResults', ar.uuid, ar);
}

describe('Assessment State (TEST-DASH-03)', () => {
  it('months back, clamped to the end of the month', () => {
    expect(monthsBefore('2026-12-21', 12)).toBe('2025-12-21');
    expect(monthsBefore('2027-03-31', 1)).toBe('2027-02-28');
    expect(monthsBefore('2028-03-31', 1)).toBe('2028-02-29');
    expect(monthsBefore('2027-01-15', 3)).toBe('2026-10-15');
    expect(monthsBefore('2028-02-29', -12)).toBe('2029-02-28');
  });

  it('two audits on one day: the one made later counts, however the store returns them (ADR-0060 §1)', () => {
    const web = ssp('aaaaaaaa-0000-4000-8000-000000000001', 'Web', ['C1']);
    const p = plan(web, ['C1']);
    const first = { ...results(p, { C1: ['satisfied', '2026-12-20'] }), createdAt: '2026-12-20T09:00:00.000Z' };
    const second = { ...results(p, { C1: ['not-satisfied', '2026-12-20'] }), createdAt: '2026-12-20T15:00:00.000Z' };
    const failed = (all: (typeof first)[]) =>
      computeAssessmentState({ ssps: [web], isRequired: () => true, results: all, plans: [p], poams: [], months: 12, today: '2026-12-21' }).totals['not-satisfied'];
    expect(failed([first, second])).toBe(1);
    expect(failed([second, first])).toBe(1);
  });

  it('buckets each required control by its latest finding; removed controls are not counted; POA&M counts per SSP', () => {
    const web = ssp('aaaaaaaa-0000-4000-8000-000000000001', 'Web', ['C1', 'C2', 'C3', 'C4', 'GONE']);
    const mail = ssp('aaaaaaaa-0000-4000-8000-000000000002', 'Mail', ['C1']);
    const p1 = plan(web, ['C1', 'C2', 'C3']);
    const p2 = plan(web, ['C1', 'C2']);
    const old = results(p1, { C1: ['satisfied', '2025-06-01'], C2: ['not-satisfied', '2025-06-01'], C3: ['satisfied', '2025-06-01'] });
    // newer results: C1 now not satisfied, C2 now satisfied; C3 keeps its old (outdated) finding; C4 never.
    const recent = results(p2, { C1: ['not-satisfied', '2026-11-30'], C2: ['satisfied', '2026-12-01'] });
    let poam = createPoam({ results: recent, sspUuid: web.uuid, sspTitle: 'Web', title: 'POA&M', factsOf: () => undefined }).poam;
    poam = withPoamRow(poam, 'C1', { owner: '', due: '2026-12-01', status: 'open' }); // overdue on 2026-12-21
    const state = computeAssessmentState({
      ssps: [web, mail],
      isRequired: (_s, controlId) => controlId !== 'GONE',
      results: [old, recent],
      plans: [p1, p2],
      poams: [{ ...rec('planOfActionAndMilestones', poam.uuid, poam) }],
      months: 12,
      today: '2026-12-21',
    });
    expect(state.cutoff).toBe('2025-12-21');
    const webRow = state.bySsp.find((r) => r.uuid === web.uuid)!;
    expect(webRow.counts).toEqual({ satisfied: 1, 'not-satisfied': 1, outdated: 1, never: 1 });
    expect(webRow.total).toBe(4);
    expect(webRow.currentPercent).toBe(50);
    expect(webRow.lastAssessed).toBe('2026-12-01');
    expect(webRow.poam).toEqual({ open: 1, overdue: 1 });
    const mailRow = state.bySsp.find((r) => r.uuid === mail.uuid)!;
    expect(mailRow.counts).toEqual({ satisfied: 0, 'not-satisfied': 0, outdated: 0, never: 1 });
    expect(mailRow.lastAssessed).toBe('');
    expect(state.totals).toEqual({ satisfied: 1, 'not-satisfied': 1, outdated: 1, never: 2 });

    // With 24 months, the 2025 finding of C3 is current again.
    const longer = computeAssessmentState({ ssps: [web], isRequired: (_s, c) => c !== 'GONE', results: [old, recent], plans: [p1, p2], poams: [], months: 24, today: '2026-12-21' });
    expect(longer.bySsp[0]!.counts).toEqual({ satisfied: 2, 'not-satisfied': 1, outdated: 0, never: 1 });
  });

  it('"not applicable" is left out, as in the share implemented, unless an audit currently says otherwise', () => {
    const web = ssp('aaaaaaaa-0000-4000-8000-000000000001', 'Web', ['C1', 'C2', 'C3', 'C4', 'C5']);
    web.artifact.controlImplementation.implementedRequirements.forEach((r, i) => {
      r.byComponents = [{ uuid: `b${i}`, componentUuid: 'c', description: 'x', implementationStatus: { state: i === 0 ? 'implemented' : 'not-applicable' } }];
    });
    const p = plan(web, ['C1', 'C2', 'C3', 'C4', 'C5']);
    // C2 passed, C3 failed long ago, C4 never assessed: left out. C5 failed now: the audit doubts "not applicable".
    const r = results(p, { C1: ['satisfied', '2026-12-01'], C2: ['satisfied', '2026-12-05'], C3: ['not-satisfied', '2024-01-01'], C5: ['not-satisfied', '2026-12-01'] });
    const [row] = computeAssessmentState({ ssps: [web], isRequired: () => true, results: [r], plans: [p], poams: [], months: 12, today: '2026-12-21' }).bySsp;
    expect(row!.counts).toEqual({ satisfied: 1, 'not-satisfied': 1, outdated: 0, never: 0 });
    expect(row!.total).toBe(2);
    expect(row!.lastAssessed).toBe('2026-12-05'); // it was assessed that day
  });

  it('results imported from another workspace count: they name the plan by document-id (ADR-0062)', () => {
    const web = ssp('aaaaaaaa-0000-4000-8000-000000000001', 'Web', ['C1']);
    const p = plan(web, ['C1']);
    const r = results(p, { C1: ['satisfied', '2026-12-01'] });
    const documentIds = [{ scheme: 'https://www.ietf.org/rfc/rfc9562', identifier: 'cccccccc-0000-4000-8000-000000000001' }];
    p.artifact.metadata.documentIds = documentIds;
    r.artifact.backMatter!.resources![0]!.documentIds = documentIds;
    const state = computeAssessmentState({ ssps: [web], isRequired: () => true, results: [r], plans: [p], poams: [], months: 12, today: '2026-12-21' });
    expect(state.bySsp[0]!.counts.satisfied).toBe(1);
  });

  it('results whose plan or SSP is not in the workspace are not counted', () => {
    const web = ssp('aaaaaaaa-0000-4000-8000-000000000001', 'Web', ['C1']);
    const p = plan(web, ['C1']);
    const r = results(p, { C1: ['satisfied', '2026-12-01'] });
    const state = computeAssessmentState({ ssps: [web], isRequired: () => true, results: [r], plans: [], poams: [], months: 12, today: '2026-12-21' });
    expect(state.bySsp[0]!.counts.never).toBe(1);
  });
});
