/**
 * Results of an automated audit (ADR-0104): what could not be checked keeps its reason and counts as not assessed; several objectives of a
 * control keep their evidence each; "satisfied" only when nothing is missing. Decision IDs: ADR-0001, ADR-0104, ADR-0058. Covers TEST-AUDIT-01.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests, type StoredArtifact } from '@/data/db';
import { _resetComplianceForTests, checkDocumentCompliance } from '@/data/complianceCheck';
import { createAssessmentResults, resultRowsOf, resultSummary, withResultRow } from '@/data/assessmentResultsGeneration';
import { latestFindings } from '@/data/latestFindings';
import { outcomeOf } from '@/features/automation/outcome';
import { leafObjectives } from '@/models/assessmentObjectives';
import { buildExportDocument } from '@/models/exportDocument';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { AssessmentResults } from '@/models/assessmentResults';
import type { Part } from '@/models/control';

const PARTS: Part[] = [
  { id: 'K1_obj', name: 'assessment-objective', prose: 'Determine if', parts: [{ id: 'K1_obj.a', name: 'assessment-objective', prose: 'logs exist' }, { id: 'K1_obj.b', name: 'assessment-objective', prose: 'logs are kept' }] },
  { id: 'K1_asm', name: 'assessment-method', props: [{ name: 'method', value: 'TEST', ns: 'http://csrc.nist.gov/ns/rmf' }] },
];
const plan = {
  uuid: 'aaaaaaaa-0000-4000-8000-000000000001',
  metadata: { title: 'Plan', version: '1', oscalVersion: '1.2.3', lastModified: '2027-01-01T00:00:00Z' },
  importSsp: { href: '#x' },
  localDefinitions: { objectivesAndMethods: [{ controlId: 'K1', parts: PARTS }] },
  reviewedControls: { controlSelections: [{ includeControls: [{ controlId: 'K1' }, { controlId: 'K2' }] }] },
} as AssessmentPlan;
const blank = () => createAssessmentResults({ plan: { uuid: plan.uuid, type: 'assessmentPlan', artifact: plan } as StoredArtifact<AssessmentPlan>, title: 'Audit' });
const RECORD = { evidence: 'e', evidenceHref: '', date: '2027-01-10', title: 'K1', methods: ['TEST'], tool: 'claude 1' };
const row = (ar: AssessmentResults, id = 'K1') => resultRowsOf(ar).find((r) => r.controlId === id)!;
const valid = async (ar: AssessmentResults) => (await checkDocumentCompliance('assessmentResults', buildExportDocument('assessmentResults', ar))).status;

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  _resetComplianceForTests();
});

describe('What could not be checked (TEST-AUDIT-01)', () => {
  const unchecked = () => withResultRow(blank(), 'K1', { ...RECORD, state: 'not-assessed', notChecked: 'No access to the server.' });

  it('is not assessed, with its reason, day and tool; no finding says anything', async () => {
    const ar = unchecked();
    expect(row(ar)).toMatchObject({ state: 'not-assessed', notChecked: 'No access to the server.', date: '2027-01-10', tool: 'claude 1', evidence: '' });
    expect(row(ar, 'K2').notChecked).toBeUndefined();
    expect(resultSummary(ar)).toMatchObject({ satisfied: 0, notSatisfied: 0, notAssessed: 2 });
    expect(latestFindings([ar]).size).toBe(0);
    expect(await valid(ar)).toBe('compliant');
  });

  it('goes when somebody assesses it, or clears it', () => {
    const done = withResultRow(unchecked(), 'K1', { ...RECORD, state: 'satisfied' });
    expect(row(done)).toMatchObject({ state: 'satisfied', evidence: 'e' });
    expect(row(done).notChecked).toBeUndefined();
    expect(done.results[0]!.observations).toHaveLength(1);
    expect(withResultRow(unchecked(), 'K1', { ...RECORD, state: 'not-assessed' }).results[0]!.observations).toBeUndefined();
  });

  it('takes the place of an earlier outcome', () => {
    const ar = withResultRow(withResultRow(blank(), 'K1', { ...RECORD, state: 'satisfied' }), 'K1', { ...RECORD, state: 'not-assessed', notChecked: 'r' });
    expect(row(ar)).toMatchObject({ state: 'not-assessed', notChecked: 'r' });
    expect(ar.results[0]!.findings).toBeUndefined();
  });
});

describe('Evidence per objective (TEST-AUDIT-01)', () => {
  const objectives = [
    { id: 'K1_obj.a', state: 'satisfied' as const, evidence: 'journald runs', methods: ['TEST'] },
    { id: 'K1_obj.b', state: 'not-satisfied' as const, evidence: '7 days', methods: ['EXAMINE'] },
  ];
  it('each has an observation of its own beside that of the control, also after recording it again', async () => {
    let ar = withResultRow(blank(), 'K1', { ...RECORD, state: 'not-satisfied', objectives });
    ar = withResultRow(ar, 'K1', { ...RECORD, state: 'not-satisfied', objectives });
    const { observations, findings } = ar.results[0]!;
    expect(observations!.map((o) => [o.title, o.description, o.methods])).toEqual([[undefined, 'e', ['TEST']], ['K1_obj.a', 'satisfied: journald runs', ['TEST']], ['K1_obj.b', 'not-satisfied: 7 days', ['EXAMINE']]]);
    expect(findings![0]!.relatedObservations!.map((r) => r.observationUuid)).toEqual(observations!.map((o) => o.uuid));
    expect(row(ar)).toMatchObject({ state: 'not-satisfied', evidence: 'e' });
    expect(await valid(ar)).toBe('compliant');
  });

  it('keeps what somebody else observed about the control', () => {
    const ar = withResultRow(blank(), 'K1', { ...RECORD, state: 'satisfied', objectives });
    const result = ar.results[0]!;
    const own = { ...structuredClone(result.observations![1]!), uuid: 'bbbbbbbb-0000-4000-8000-000000000001', title: 'Walk through the room' };
    result.observations!.push(own);
    result.findings![0]!.relatedObservations!.push({ observationUuid: own.uuid });
    const next = withResultRow(ar, 'K1', { ...RECORD, state: 'not-satisfied', objectives }).results[0]!;
    expect(next.observations!.map((o) => o.title)).toEqual([undefined, 'Walk through the room', 'K1_obj.a', 'K1_obj.b']);
    expect(next.findings![0]!.relatedObservations).toHaveLength(4);
  });

  it('names the innermost objectives, with what stands above them', () => {
    expect(leafObjectives(PARTS)).toEqual([{ id: 'K1_obj.a', text: 'Determine if logs exist' }, { id: 'K1_obj.b', text: 'Determine if logs are kept' }]);
    expect(leafObjectives([{ name: 'assessment-objective', prose: 'x' }])).toEqual([{ id: '', text: 'x' }]);
    expect(leafObjectives([])).toEqual([]);
  });
});

describe('The outcome of a control (TEST-AUDIT-01)', () => {
  const ids = ['a', 'b'];
  const r = (state: 'satisfied' | 'not-satisfied' | 'not-checked', objective?: string) => ({ control: 'K', state, evidence: `${state} ${objective ?? ''}`.trim(), date: '2027-01-10', ...(objective ? { objective } : {}) });
  it.each([
    ['all objectives', [r('satisfied', 'a'), r('satisfied', 'b')], 'satisfied'],
    ['one of two', [r('satisfied', 'a')], 'not-checked'],
    ['one not checked', [r('satisfied', 'a'), r('not-checked', 'b')], 'not-checked'],
    ['one failed, the other not checked', [r('not-satisfied', 'a'), r('not-checked', 'b')], 'not-satisfied'],
    ['one failed, the other missing', [r('not-satisfied', 'a')], 'not-satisfied'],
    ['the control as a whole', [r('satisfied')], 'satisfied'],
    ['rules of a scanner, one not checked', [r('satisfied'), r('not-checked')], 'not-checked'],
  ])('%s', (_n, results, state) => {
    expect(outcomeOf(results, ids).state).toBe(state);
  });
  it('says which objective nobody reported', () => {
    expect(outcomeOf([r('satisfied', 'a')], ids).evidence).toBe('not-checked (b): Nothing was reported for it.\n\nsatisfied (a): satisfied a');
    expect(outcomeOf([r('satisfied', 'a')], ['a'])).toMatchObject({ state: 'satisfied', evidence: 'satisfied a' });
  });
});
