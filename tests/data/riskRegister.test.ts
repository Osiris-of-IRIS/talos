/**
 * The risks of processes and assets (ADR-0114; BSI 300-1, annex 3): drafted, rated, the plan authorized by the risk owner, approved by the
 * management until a day, done, reviewed. All of it in OSCAL's fields of a POA&M. Decision IDs: ADR-0001, ADR-0114, ADR-0103.
 * Covers TEST-REG-02.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { _resetComplianceForTests, checkDocumentCompliance } from '@/data/complianceCheck';
import { newPoam } from '@/data/poamGeneration';
import { itemState, overdueSince } from '@/data/poamState';
import { missingInAnalysis, type AnalysisInput } from '@/data/riskAnalysis';
import { addRisks, approveRisk, changedNeed, closeRisk, endedApprovals, highestNumber, measuresDone, registerRisks, returnRisk, saveRisk, submitRisk, type RiskDraft } from '@/data/riskRegister';
import { riskCases } from '@/data/riskApproval';
import { buildExportDocument } from '@/models/exportDocument';
import type { PlanOfActionAndMilestones } from '@/models/poam';

const NORA = { uuid: 'eeeeeeee-0000-4000-8000-000000000001', type: 'person' as const, name: 'Nora Feldkamp' };
const JONAS = { uuid: 'eeeeeeee-0000-4000-8000-000000000002', type: 'person' as const, name: 'Jonas Berg' };
const DAY = '2027-02-01';
const DRAFT: RiskDraft = {
  title: 'Feuer: Fertigung', subject: { kind: 'process', id: 'u1', name: 'GP-02 Fertigung' }, threats: ['G 0.1'], goals: ['availability'],
  description: 'A fire stops the production.', inPlace: '3 of 5 controls are met.', owner: NORA,
};
const INPUT: AnalysisInput = {
  title: 'Feuer: Fertigung', by: NORA, description: 'A fire stops the production for weeks.', threats: ['G 0.1'], goals: ['availability', 'integrity'], inPlace: 'Fire alarm.',
  likelihood: 'rare', impact: 'existential', impactReason: 'No second site.', treatment: 'mitigate', measures: 'Second site.', due: '2027-06-30',
  residualLikelihood: 'rare', residualImpact: 'limited', priority: 2,
};
const plan = (drafts: RiskDraft[] = [DRAFT], from = 0) => newPoam({ title: 'Plan' }, (p) => Object.assign(p, addRisks(p, drafts, from)));
const the = (poam: PlanOfActionAndMilestones, today = DAY, i = 0) => registerRisks(poam, today)[i]!;
const risk = (poam: PlanOfActionAndMilestones) => poam.risks![0]!;
const submitted = (change: Partial<AnalysisInput> = {}, poam = plan()) => submitRisk(poam, the(poam).key, { ...INPUT, ...change }, { day: DAY });
const yes = (poam: PlanOfActionAndMilestones, change: object = {}) => approveRisk(poam, the(poam).key, { by: JONAS, until: '2028-01-31', note: '', href: '', day: DAY, acceptable: 'medium', ...change });
const valid = async (poam: PlanOfActionAndMilestones) => (await checkDocumentCompliance('planOfActionAndMilestones', buildExportDocument('planOfActionAndMilestones', poam))).issues;

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  _resetComplianceForTests();
});

describe('The register (TEST-REG-02)', () => {
  it('numbers new risks on from the highest one, and keeps what the draft says', async () => {
    const poam = plan([DRAFT, { ...DRAFT, title: 'Wasser', subject: { kind: 'asset', id: 'A1', name: 'Server' }, owner: undefined }], 11);
    expect(registerRisks(poam, DAY).map((r) => [r.number, r.step])).toEqual([['R-012', 'rate'], ['R-013', 'rate']]);
    expect(highestNumber([poam])).toBe(13);
    expect(the(poam)).toMatchObject({ title: 'Feuer: Fertigung', subject: DRAFT.subject, facts: { by: 'Nora Feldkamp', description: DRAFT.description, threats: ['G 0.1'], goals: ['availability'], inPlace: '3 of 5 controls are met.' } });
    expect(the(poam).facts.rating).toBeUndefined();
    expect(the(poam, DAY, 1)).toMatchObject({ subject: { kind: 'asset', id: 'A1', name: 'Server' }, facts: { by: '' } });
    expect(await valid(poam)).toEqual([]);
  });

  it('leaves the items about controls alone, and the page of those leaves out these', () => {
    const poam = plan();
    expect(riskCases(poam, { controlOf: () => ({ id: 'x', title: 'x' }), today: DAY })).toEqual([]);
    const other = structuredClone(poam);
    other.poamItems.push({ uuid: crypto.randomUUID(), title: 'Other', description: 'x' });
    expect(registerRisks(other, DAY)).toHaveLength(1);
  });

  it('is saved half filled; a rating needs somebody who rates', () => {
    const poam = plan();
    const { key } = the(poam);
    const half = saveRisk(poam, key, { ...INPUT, likelihood: '', residualLikelihood: '' });
    expect(the(half)).toMatchObject({ step: 'rate', facts: { impact: 'existential', impactReason: 'No second site.', goals: ['integrity', 'availability'], priority: 2 } });
    const rated = saveRisk(poam, key, INPUT);
    expect(the(rated)).toMatchObject({ step: 'submit', due: '2027-06-30', facts: { rating: { likelihood: 'rare', impact: 'existential', level: 'medium' }, residual: { level: 'low' }, impactReason: 'No second site.' } });
    expect(() => saveRisk(poam, key, { ...INPUT, by: { ...NORA, name: '' } })).toThrow();
    expect(the(saveRisk(rated, key, { ...INPUT, likelihood: '' })).step).toBe('rate');
    expect(() => saveRisk(submitted(), the(submitted()).key, INPUT)).toThrow();
  });

  it('names what is missing before it can be submitted', () => {
    expect(missingInAnalysis(INPUT, { needsDue: true })).toEqual([]);
    const empty: AnalysisInput = { ...INPUT, by: { ...NORA, name: ' ' }, description: '', goals: [], likelihood: '', impact: '', impactReason: ' ', treatment: '', measures: '', due: '', residualLikelihood: '', residualImpact: '' };
    expect(missingInAnalysis(empty, { needsDue: true })).toEqual(['owner', 'description', 'goals', 'likelihood', 'impact', 'impactReason', 'treatment']);
    expect(missingInAnalysis({ ...empty, treatment: 'mitigate' }, { needsDue: true })).toEqual(expect.arrayContaining(['measures', 'due', 'residual']));
    expect(missingInAnalysis({ ...INPUT, treatment: 'accept', measures: '', due: '', residualLikelihood: '', residualImpact: '' }, { needsDue: true })).toEqual([]);
    expect(missingInAnalysis({ ...INPUT, due: '2027-02-30' }, { needsDue: true })).toEqual(['due']);
    expect(missingInAnalysis({ ...INPUT, due: '' }, { needsDue: false })).toEqual([]);
    expect(() => submitted({ impactReason: '' })).toThrow();
    expect(() => submitted({ due: '' })).toThrow();
  });

  it('the risk owner authorizes the plan of measures with it; then the management decides', async () => {
    const poam = submitted();
    expect(the(poam)).toMatchObject({ step: 'decide', authorized: DAY });
    expect(risk(poam).riskLog!.entries.at(-1)).toMatchObject({ statusChange: 'deviation-requested', loggedBy: [{ partyUuid: NORA.uuid, roleId: 'risk-owner' }] });
    expect(risk(poam).props).toContainEqual({ name: 'priority', value: '2' });
    expect(risk(poam).characterizations!.map((c) => c.facets[0]!.props![0]!.value)).toEqual(['initial', 'adjusted']);
    expect(risk(poam).mitigatingFactors).toHaveLength(1);
    expect(await valid(poam)).toEqual([]);
  });

  it('without a treatment what remains is what was there', () => {
    const poam = submitted({ treatment: 'accept', measures: '', due: '', residualLikelihood: 'rare', residualImpact: 'negligible' });
    expect(the(poam).facts).toMatchObject({ rating: { level: 'medium' }, residual: { likelihood: 'rare', impact: 'existential', level: 'medium' } });
    expect(the(poam).due).toBe('');
  });

  it('the level comes from the matrix of the institution', () => {
    const matrix = { negligible: ['low', 'low', 'low', 'low'], limited: ['high', 'high', 'high', 'high'], considerable: ['high', 'high', 'high', 'high'], existential: ['very-high', 'very-high', 'very-high', 'very-high'] } as const;
    const own = plan();
    expect(the(submitRisk(own, the(own).key, INPUT, { day: DAY, matrix })).facts).toMatchObject({ rating: { level: 'very-high' }, residual: { level: 'high' } });
  });

  it('approved: the measures are still to do and become overdue; done, what remains is accepted until the end; then it is reviewed', async () => {
    const approved = yes(submitted());
    expect(the(approved)).toMatchObject({ step: 'treat', approval: { by: 'Jonas Berg', until: '2028-01-31' }, samePerson: false });
    expect(itemState(risk(approved), DAY)).toBe('open');
    expect(overdueSince(risk(approved), '2027-07-01')).toBe('2027-06-30');
    expect(() => measuresDone(approved, the(approved).key, { proof: ' ', href: '', day: '2027-06-01' })).toThrow();
    const done = measuresDone(approved, the(approved).key, { proof: 'Contract signed', href: '', day: '2027-06-01' });
    expect(the(done, '2027-06-02')).toMatchObject({ step: 'approved', approval: { by: 'Jonas Berg', until: '2028-01-31' } });
    expect(itemState(risk(done), '2027-07-01')).toBe('accepted');
    expect(overdueSince(risk(done), '2027-07-01')).toBeUndefined();
    expect(risk(done).remediations![0]!.lifecycle).toBe('completed');
    expect(the(done, '2028-01-31').step).toBe('approved');
    expect(the(done, '2028-02-01').step).toBe('review');
    expect(the(approved, '2028-02-01').step).toBe('review');
    expect(await valid(done)).toEqual([]);
  });

  it('what is only accepted has nothing to do', () => {
    const poam = yes(submitted({ treatment: 'accept', measures: '' }));
    expect(the(poam).step).toBe('approved');
    expect(() => measuresDone(poam, the(poam).key, { proof: 'x', href: '', day: DAY })).toThrow();
  });

  it('what remains above the limit is an exception, and needs a reason', () => {
    const high = submitted({ residualLikelihood: 'very-frequent', residualImpact: 'limited' });
    expect(the(high).facts.residual!.level).toBe('high');
    expect(() => yes(high)).toThrow();
    const exception = yes(high, { note: 'No other way this year.' });
    expect(risk(exception).riskLog!.entries.at(-1)).toMatchObject({ title: 'Exception approved by the management', description: 'No other way this year.' });
    expect(the(yes(high, { acceptable: 'high' })).step).toBe('treat');
    expect(the(yes(high, { acceptable: undefined })).step).toBe('treat');
  });

  it('is sent back with a reason, and submitted again; only what waits is decided', () => {
    const poam = submitted();
    const { key } = the(poam);
    const back = returnRisk(poam, key, { by: JONAS, reason: 'Too expensive.', day: DAY });
    expect(the(back)).toMatchObject({ step: 'submit', returned: { by: 'Jonas Berg', reason: 'Too expensive.' } });
    expect(() => yes(back)).toThrow();
    expect(() => returnRisk(back, key, { by: JONAS, reason: 'x', day: DAY })).toThrow();
    const again = submitRisk(back, key, INPUT, { day: DAY });
    expect(the(again)).toMatchObject({ step: 'decide' });
    expect(the(again).returned).toBeUndefined();
    expect(() => yes(again, { until: DAY })).toThrow();
    expect(() => yes(again, { by: { ...JONAS, name: '' } })).toThrow();
    expect(() => returnRisk(again, key, { by: JONAS, reason: ' ', day: DAY })).toThrow();
  });

  it('a review submits it again; the approval before holds until the management decides', () => {
    const base = yes(submitted());
    const finished = measuresDone(base, the(base).key, { proof: 'x', href: '', day: '2027-06-01' });
    const asked = submitRisk(finished, the(finished).key, { ...INPUT, treatment: 'accept' }, { day: '2027-12-01' });
    expect(the(asked, '2027-12-01').step).toBe('decide');
    expect(itemState(risk(asked), '2027-12-01')).toBe('accepted');
    const renewed = approveRisk(asked, the(asked).key, { by: JONAS, until: '2028-12-01', note: '', href: '', day: '2027-12-02' });
    expect(the(renewed, '2028-06-01')).toMatchObject({ step: 'approved', approval: { until: '2028-12-01' } });
  });

  it('says when the same person asked and approved', () => {
    const poam = submitted();
    expect(the(yes(poam, { by: NORA })).samePerson).toBe(true);
    // Also when somebody typed the name, and TALOS made a new uuid for it.
    const typed = yes(poam, { by: { ...NORA, uuid: 'eeeeeeee-0000-4000-8000-000000000009' } });
    expect(the(typed).samePerson).toBe(true);
    expect(typed.metadata.parties!.filter((p) => p.name === NORA.name)).toHaveLength(1);
  });

  it('an answer of the management counts only for what was asked last', () => {
    const poam = submitted();
    const again = submitRisk(returnRisk(poam, the(poam).key, { by: JONAS, reason: 'No.', day: DAY }), the(poam).key, INPUT, { day: DAY });
    risk(again).status = 'open'; // by another program
    expect(the(again)).toMatchObject({ step: 'submit' });
    expect(the(again).returned).toBeUndefined();
  });

  it('remembers the need of its process, and says what has changed since it was submitted', async () => {
    const need = { confidentiality: 'normal', availability: 'high' } as const;
    const poam = plan();
    const asked = submitRisk(poam, the(poam).key, INPUT, { day: DAY, need });
    expect(the(asked).need).toEqual(need);
    expect(changedNeed(the(asked), need)).toEqual([]);
    const now = { confidentiality: 'high', integrity: 'normal', availability: 'high' } as const;
    const change = [{ goal: 'confidentiality', before: 'normal', now: 'high' }, { goal: 'integrity', before: undefined, now: 'normal' }];
    expect(changedNeed(the(asked), now)).toEqual(change);
    expect(changedNeed(the(yes(asked)), now)).toEqual(change);
    expect(await valid(asked)).toEqual([]);
    // Submitted again it was looked at again.
    expect(changedNeed(the(submitRisk(yes(asked), the(asked).key, INPUT, { day: DAY, need: now })), now)).toEqual([]);
  });

  it('says nothing where nobody knows the need, or where the risk is worked on or closed', () => {
    const now = { availability: 'high' } as const;
    expect(changedNeed(the(submitted()), now)).toEqual([]); // submitted before v0.70.0
    const poam = plan();
    const asked = submitRisk(poam, the(poam).key, INPUT, { day: DAY, need: {} });
    expect(changedNeed(the(asked), undefined)).toEqual([]); // the process is gone
    expect(changedNeed(the(asked), now)).toHaveLength(1);
    expect(changedNeed(the(returnRisk(asked, the(asked).key, { by: JONAS, reason: 'No.', day: DAY })), now)).toEqual([]);
    expect(changedNeed(the(closeRisk(asked, the(asked).key, { proof: 'x', href: '', day: DAY })), now)).toEqual([]);
  });

  it('names approvals that have ended while measures are still to do', () => {
    const poam = yes(submitted());
    expect(endedApprovals(poam, '2028-01-31')).toEqual([]);
    expect(endedApprovals(poam, '2028-02-01')).toEqual([{ key: the(poam).key, until: '2028-01-31' }]);
  });

  it('is closed with a reason when it does not exist any more, and stays in the register', () => {
    const poam = yes(submitted());
    expect(() => closeRisk(poam, the(poam).key, { proof: '', href: '', day: DAY })).toThrow();
    const closed = closeRisk(poam, the(poam).key, { proof: 'The process was sold.', href: '', day: DAY });
    expect(the(closed)).toMatchObject({ step: 'closed', number: 'R-001' });
  });

  it('works with 1,000 risks in less than a second', () => {
    const poam = plan(Array.from({ length: 1000 }, (_, i) => ({ ...DRAFT, title: `Risk ${i}` })));
    const start = performance.now();
    expect(registerRisks(submitRisk(poam, the(poam).key, INPUT, { day: DAY }), DAY)).toHaveLength(1000);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});
