/**
 * POA&M from assessment results (ADR-0059, ticket #11c; PO Q4 2026-12-20): one item per
 * not-satisfied finding, copying the finding and its observation, with one risk (status, due date)
 * whose planned remediation names the owner; ordered so that a control another one "requires" (BSI
 * `links rel=required`) comes first, ties by BSI effort 0, then 1–5, then none; "related" links are
 * only reported. Editing owner, due date and status; schema-valid at every step (ADR-0040).
 * Covers TEST-POAM-01.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { createPoam } from '@/data/poamGeneration';
import { orderPoamEntries, type ControlFacts } from '@/data/poamOrder';
import { poamRowsOf, withPoamRow, withPoamRowPatch } from '@/data/poamRows';
import { createAssessmentResults, withResultRow } from '@/data/assessmentResultsGeneration';
import { checkArtifactCompliance, _resetComplianceForTests } from '@/data/complianceCheck';
import { getDocumentKeywords, withDocumentKeywords } from '@/models/documentProps';
import { withEditedRow } from '@/data/assessmentPlanGeneration';
import { parseOscalUpload } from '@/data/fileIo';
import type { StoredArtifact } from '@/data/db';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { AssessmentResults } from '@/models/assessmentResults';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { storeReferenced } from './referencedDocument';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';

const SSP_UUID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function resultsRecord(): StoredArtifact<AssessmentResults> {
  const fixture = parseOscalUpload<AssessmentPlan>(
    readFileSync(join(__dirname, 'assessment-plan-minimal.json'), 'utf-8'),
  ).record;
  let plan = structuredClone(fixture.artifact);
  for (const id of ['AC-2', 'AC-3', 'AU-6']) {
    plan.reviewedControls.controlSelections[0]!.includeControls!.push({ controlId: id });
    plan = withEditedRow(plan, id, { objective: `${id} objective`, methods: ['EXAMINE'] });
  }
  plan.metadata.props = withDocumentKeywords(plan.metadata.props, ['Audit 2027-Q1']);
  let ar = createAssessmentResults({ plan: { ...fixture, artifact: plan }, title: 'Results' });
  ar = withResultRow(ar, 'IA-5', {
    state: 'not-satisfied',
    evidence: 'Shared passwords.',
    evidenceHref: '',
    date: '2027-01-15',
    title: 'IA-5 Authenticators',
  });
  ar = withResultRow(ar, 'AC-2', {
    state: 'not-satisfied',
    evidence: 'No reviews.',
    evidenceHref: '',
    date: '2027-01-15',
    title: 'AC-2 Accounts',
  });
  ar = withResultRow(ar, 'AC-3', {
    state: 'satisfied',
    evidence: 'ok',
    evidenceHref: '',
    date: '2027-01-15',
    title: 'AC-3',
  });
  ar = withResultRow(ar, 'AU-6', {
    state: 'not-satisfied',
    evidence: 'No log review.',
    evidenceHref: '',
    date: '2027-01-15',
    title: 'AU-6 Audit review',
  });
  return {
    uuid: ar.uuid,
    type: 'assessmentResults',
    origin: 'user',
    createdAt: '',
    updatedAt: '',
    artifact: ar,
  };
}

// IA-5 requires AU-6 (so AU-6 first even though its effort is higher); AC-2 has effort 0; AU-6 effort 3;
// IA-5 effort 1; AC-2 is "related" to IA-5.
const facts: Record<string, ControlFacts> = {
  'IA-5': { effort: 1, requires: ['AU-6'], related: ['AC-2'] },
  'AC-2': { effort: 0, requires: [], related: [] },
  'AU-6': { effort: 3, requires: [], related: [] },
};
const factsOf = (id: string) => facts[id];

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  _resetComplianceForTests();
  await storeReferenced('systemSecurityPlan', SSP_UUID);
});

describe('POA&M from assessment results (TEST-POAM-01)', () => {
  it('orders: prerequisites first, then effort 0, 1–5, none; cycles fall back to effort order and are reported', () => {
    const e = (key: string, effort: number | undefined, requires: string[] = []) => ({
      key,
      effort,
      requires,
    });
    expect(orderPoamEntries([e('A', undefined), e('B', 5), e('C', 0), e('D', 2)]).order).toEqual([
      'C',
      'D',
      'B',
      'A',
    ]);
    // D requires A: A (no effort) must come before D, D still ahead of B
    expect(
      orderPoamEntries([e('A', undefined), e('B', 5), e('C', 0), e('D', 2, ['A'])]).order,
    ).toEqual(['C', 'B', 'A', 'D']);
    const cyclic = orderPoamEntries([e('X', 2, ['Y']), e('Y', 1, ['X']), e('Z', 0)]);
    expect(cyclic.order).toEqual(['Z', 'Y', 'X']);
    expect(cyclic.cyclic).toEqual(['X', 'Y']);
    // requirements on controls that are not items are ignored
    expect(orderPoamEntries([e('A', 1, ['NOT-AN-ITEM'])]).order).toEqual(['A']);
  });

  it('creates one item per not-satisfied finding with its finding, observation and an open risk; keyword and SSP', async () => {
    const results = resultsRecord();
    const { poam, empty } = createPoam({
      results,
      sspUuid: SSP_UUID,
      sspTitle: 'Webserver',
      title: 'POA&M',
      factsOf,
    });
    expect(empty).toBe(false);
    const rows = poamRowsOf(poam, factsOf);
    expect(rows.map((r) => r.controlId)).toEqual(['AC-2', 'AU-6', 'IA-5']);
    expect(rows.map((r) => r.status)).toEqual(['open', 'open', 'open']);
    expect(rows[2]).toMatchObject({
      title: 'IA-5 Authenticators',
      evidence: 'Shared passwords.',
      effort: 1,
      prerequisites: ['AU-6'],
      related: ['AC-2'],
    });
    expect(poam.findings).toHaveLength(3);
    expect(poam.observations).toHaveLength(3);
    expect(poam.risks).toHaveLength(3);
    expect(getDocumentKeywords(poam.metadata.props)).toEqual(['Audit 2027-Q1']);
    const ssp = poam.backMatter!.resources!.find((r) => `#${r.uuid}` === poam.importSsp!.href)!;
    expect(ssp.documentIds![0]!.identifier).toBe(SSP_UUID);
    expect(
      poam.backMatter!.resources!.some((r) => r.documentIds?.[0]?.identifier === results.uuid),
    ).toBe(true);
    expect((await checkArtifactCompliance('planOfActionAndMilestones', poam)).status).toBe(
      'compliant',
    );
  });

  it('edits owner, due date and status; the owner is a party with a responsible role on the remediation', async () => {
    let { poam } = createPoam({
      results: resultsRecord(),
      sspUuid: SSP_UUID,
      sspTitle: 'Webserver',
      title: 'P',
      factsOf,
    });
    poam = withPoamRow(poam, 'IA-5', {
      owner: 'Erika Mustermann',
      due: '2027-03-31',
      status: 'remediating',
    });
    poam = withPoamRow(poam, 'AC-2', { owner: 'Erika Mustermann', due: '', status: 'closed' });
    const rows = poamRowsOf(poam, factsOf);
    expect(rows.find((r) => r.controlId === 'IA-5')).toMatchObject({
      owner: 'Erika Mustermann',
      due: '2027-03-31',
      status: 'remediating',
    });
    expect(rows.find((r) => r.controlId === 'AC-2')).toMatchObject({
      owner: 'Erika Mustermann',
      due: '',
      status: 'closed',
    });
    expect(poam.metadata.parties!.filter((p) => p.name === 'Erika Mustermann')).toHaveLength(1); // one party, reused
    const risk = poam.risks!.find((r) => r.deadline)!;
    expect(risk.deadline).toBe('2027-03-31T23:59:59Z');
    expect((await checkArtifactCompliance('planOfActionAndMilestones', poam)).status).toBe(
      'compliant',
    );
    // a new owner replaces the old one, whose party goes once nothing refers to it
    poam = withPoamRow(poam, 'AC-2', { owner: 'Max Muster', due: '', status: 'closed' });
    expect(poam.metadata.parties!.map((p) => p.name).sort()).toEqual([
      'Erika Mustermann',
      'Max Muster',
    ]); // Erika still owns IA-5
    // clearing the owner drops the responsible role, not the remediation
    poam = withPoamRow(poam, 'IA-5', { owner: '', due: '2027-03-31', status: 'remediating' });
    expect(poamRowsOf(poam, factsOf).find((r) => r.controlId === 'IA-5')!.owner).toBe('');
    expect(poam.metadata.parties!.map((p) => p.name)).toEqual(['Max Muster']);
    expect((await checkArtifactCompliance('planOfActionAndMilestones', poam)).status).toBe(
      'compliant',
    );
  });

  it('a patch changes only its field, on top of what is stored now (no stale row from the table)', () => {
    let { poam } = createPoam({
      results: resultsRecord(),
      sspUuid: SSP_UUID,
      sspTitle: 'W',
      title: 'P',
      factsOf,
    });
    poam = withPoamRowPatch(poam, 'IA-5', { owner: 'Erika Mustermann' });
    poam = withPoamRowPatch(poam, 'IA-5', { due: '2027-03-31' });
    poam = withPoamRowPatch(poam, 'IA-5', { status: 'remediating' });
    expect(poamRowsOf(poam, factsOf).find((r) => r.controlId === 'IA-5')).toMatchObject({
      owner: 'Erika Mustermann',
      due: '2027-03-31',
      status: 'remediating',
    });
  });

  it('an uploaded POA&M without TALOS props or risks: two items of one control stay two rows, and both are editable', async () => {
    const poam: PlanOfActionAndMilestones = {
      uuid: '99999999-0000-4000-8000-000000000003',
      metadata: {
        title: 'Uploaded',
        version: '1',
        oscalVersion: '1.2.3',
        lastModified: '2026-12-21T10:00:00Z',
      },
      poamItems: [
        { uuid: '99999999-0000-4000-8000-0000000000a1', title: 'First', description: 'x' },
        { uuid: '99999999-0000-4000-8000-0000000000a2', title: 'Second', description: 'y' },
      ],
    };
    const rows = poamRowsOf(poam, () => undefined);
    expect(rows.map((r) => r.title)).toEqual(['First', 'Second']);
    const edited = withPoamRowPatch(poam, rows[1]!.key, { status: 'closed', owner: 'Max Muster' });
    expect(poamRowsOf(edited, () => undefined).map((r) => [r.title, r.status, r.owner])).toEqual([
      ['First', 'open', ''],
      ['Second', 'closed', 'Max Muster'],
    ]);
    expect((await checkArtifactCompliance('planOfActionAndMilestones', edited)).status).toBe(
      'compliant',
    );
  });

  it('reports results without a not-satisfied finding instead of writing an invalid POA&M', () => {
    const results = resultsRecord();
    for (const id of ['IA-5', 'AC-2', 'AU-6']) {
      results.artifact = withResultRow(results.artifact, id, {
        state: 'satisfied',
        evidence: '',
        evidenceHref: '',
        date: '2027-01-15',
        title: id,
      });
    }
    expect(
      createPoam({ results, sspUuid: SSP_UUID, sspTitle: 'W', title: 'P', factsOf }).empty,
    ).toBe(true);
  });
});
