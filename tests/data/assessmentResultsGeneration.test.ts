/**
 * Assessment results from a plan (ADR-0058, ticket #11b): one results document per plan, importing it,
 * copying its objectives and reviewed controls and its run keyword; one row per control, not assessed
 * until recorded. Recording an outcome writes one observation (evidence text, link, methods, date)
 * and one finding (satisfied / not-satisfied) targeting the control's objective; clearing it removes
 * both. The summary counts outcomes; results are schema-valid at every step (ADR-0040).
 * Covers TEST-AR-01.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  createAssessmentResults,
  resultRowsOf,
  resultSummary,
  withResultRow,
} from '@/data/assessmentResultsGeneration';
import { checkArtifactCompliance, _resetComplianceForTests } from '@/data/complianceCheck';
import { getDocumentKeywords, withDocumentKeywords } from '@/models/documentProps';
import { withEditedRow } from '@/data/assessmentPlanGeneration';
import type { StoredArtifact } from '@/data/db';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseOscalUpload } from '@/data/fileIo';
import { storeReferenced } from './referencedDocument';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';

const fixture = parseOscalUpload<AssessmentPlan>(
  readFileSync(join(__dirname, 'assessment-plan-minimal.json'), 'utf-8'),
).record;
function planRecord(): StoredArtifact<AssessmentPlan> {
  // Two controls: IA-5 (from the fixture) and AC-2 (added as an edited row).
  let plan = structuredClone(fixture.artifact);
  plan.reviewedControls.controlSelections[0]!.includeControls!.push({ controlId: 'AC-2' });
  plan = withEditedRow(plan, 'AC-2', {
    objective: 'Accounts are reviewed.',
    methods: ['INTERVIEW'],
  });
  plan.metadata.props = withDocumentKeywords(plan.metadata.props, ['Audit 2027-Q1']);
  return { ...fixture, uuid: plan.uuid, artifact: plan } as StoredArtifact<AssessmentPlan>;
}

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  _resetComplianceForTests();
  await storeReferenced('assessmentPlan', fixture.artifact.uuid);
});

describe('assessment results (TEST-AR-01)', () => {
  it('creates results from a plan: import-ap, objectives, reviewed controls, keyword; every row not assessed', async () => {
    const plan = planRecord();
    const ar = createAssessmentResults({ plan, title: 'Ergebnisse' });
    const resource = ar.backMatter!.resources!.find((r) => `#${r.uuid}` === ar.importAp.href)!;
    expect(resource.documentIds![0]!.identifier).toBe(plan.uuid);
    expect(getDocumentKeywords(ar.metadata.props)).toEqual(['Audit 2027-Q1']);
    expect(ar.metadata.title).toBe('Ergebnisse');
    expect(ar.localDefinitions!.objectivesAndMethods).toEqual(
      plan.artifact.localDefinitions!.objectivesAndMethods,
    );
    expect(ar.results).toHaveLength(1);
    expect(ar.results[0]!.reviewedControls).toEqual(plan.artifact.reviewedControls);
    const rows = resultRowsOf(ar);
    expect(rows.map((r) => [r.controlId, r.state, r.methods])).toEqual([
      ['IA-5', 'not-assessed', ['EXAMINE']],
      ['AC-2', 'not-assessed', ['INTERVIEW']],
    ]);
    expect(rows[1]!.objective).toBe('Accounts are reviewed.');
    expect(resultSummary(ar)).toEqual({ total: 2, satisfied: 0, notSatisfied: 0, notAssessed: 2 });
    const report = await checkArtifactCompliance('assessmentResults', ar);
    expect(report.status).toBe('compliant');
  });

  it('recording an outcome writes an observation and a finding; editing updates them; clearing removes both', async () => {
    let ar = createAssessmentResults({ plan: planRecord(), title: 'R' });
    ar = withResultRow(ar, 'IA-5', {
      state: 'not-satisfied',
      evidence: 'Two shared admin passwords.',
      evidenceHref: 'https://intranet/ticket/42',
      date: '2027-01-15',
      title: 'IA-5 Authenticators',
    });
    const result = ar.results[0]!;
    expect(result.observations).toHaveLength(1);
    expect(result.observations![0]).toMatchObject({
      description: 'Two shared admin passwords.',
      methods: ['EXAMINE'],
      collected: '2027-01-15T00:00:00Z',
      relevantEvidence: [
        { href: 'https://intranet/ticket/42', description: 'https://intranet/ticket/42' },
      ],
    });
    expect(result.findings![0]).toMatchObject({
      title: 'IA-5 Authenticators',
      target: { type: 'objective-id', targetId: 'IA-5_obj', status: { state: 'not-satisfied' } },
      relatedObservations: [{ observationUuid: result.observations![0]!.uuid }],
    });
    expect((await checkArtifactCompliance('assessmentResults', ar)).status).toBe('compliant');

    ar = withResultRow(ar, 'IA-5', {
      state: 'satisfied',
      evidence: 'Fixed.',
      evidenceHref: '',
      date: '2027-02-01',
      title: 'IA-5 Authenticators',
    });
    expect(ar.results[0]!.observations).toHaveLength(1);
    expect(ar.results[0]!.observations![0]!.relevantEvidence).toBeUndefined();
    expect(resultRowsOf(ar)[0]).toMatchObject({
      state: 'satisfied',
      evidence: 'Fixed.',
      date: '2027-02-01',
    });
    expect(resultSummary(ar)).toEqual({ total: 2, satisfied: 1, notSatisfied: 0, notAssessed: 1 });

    ar = withResultRow(ar, 'IA-5', {
      state: 'not-assessed',
      evidence: '',
      evidenceHref: '',
      date: '',
      title: '',
    });
    expect(ar.results[0]!.observations).toBeUndefined();
    expect(ar.results[0]!.findings).toBeUndefined();
    expect((await checkArtifactCompliance('assessmentResults', ar)).status).toBe('compliant');
  });

  it('uses UNKNOWN when a row names no method, and a statement target when the control has no objective', () => {
    const plan = planRecord();
    plan.artifact.localDefinitions!.objectivesAndMethods =
      plan.artifact.localDefinitions!.objectivesAndMethods!.filter((o) => o.controlId !== 'AC-2');
    let ar = createAssessmentResults({ plan, title: 'R' });
    ar = withResultRow(ar, 'AC-2', {
      state: 'satisfied',
      evidence: 'ok',
      evidenceHref: '',
      date: '2027-01-01',
      title: 'AC-2',
    });
    expect(ar.results[0]!.observations![0]!.methods).toEqual(['UNKNOWN']);
    expect(ar.results[0]!.findings![0]!.target).toMatchObject({
      type: 'statement-id',
      targetId: 'AC-2_stm',
    });
  });
});
