/**
 * What the management has to decide (ADR-0103, BSI 300-1): an unmet SOLLTE is "not yet met" (reason and day, approved until that day) or
 * "will not be met" (risk analysis with the threats of the control, submitted by the risk owner, approved until a day). Never for a MUSS.
 * An approval lapses when what it was given for changes. Decision IDs: ADR-0001, ADR-0103, ADR-0101. Covers TEST-RISK-01, TEST-RISK-02.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { _resetComplianceForTests, checkDocumentCompliance } from '@/data/complianceCheck';
import { acceptRisk, closeItem, whyNotAcceptable } from '@/data/poamDecisions';
import { overdueItems, poamRowsOf, poamSummary, withPoamRowPatch } from '@/data/poamRows';
import { analyse, approve, classify, riskCases, sendBack, type RiskCase } from '@/data/riskApproval';
import { itemState } from '@/data/poamState';
import { analysisOf } from '@/data/riskAnalysis';
import { buildExportDocument } from '@/models/exportDocument';
import { IMPACTS, LIKELIHOODS, riskLevel } from '@/models/riskLevel';
import type { Control } from '@/models/control';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import { audit, poamFrom } from './actionFixtures';

const NORA = { uuid: 'eeeeeeee-0000-4000-8000-000000000001', type: 'person' as const, name: 'Nora Feldkamp' };
const JONAS = { uuid: 'eeeeeeee-0000-4000-8000-000000000002', type: 'person' as const, name: 'Jonas Berg' };
const verbs: Record<string, string | undefined> = { S1: 'SOLLTE', S2: 'SOLLTE', M: 'MUSS', K: 'KANN', N: undefined };
const controlWith = (id: string, verb?: string): Control => ({
  id, title: id, props: [{ name: 'threats', value: 'G 0.18, G 0.25' }],
  parts: [{ name: 'statement', prose: '', ...(verb ? { props: [{ name: 'modal_verb', value: verb }] } : {}) }],
});
const controlOf = (id: string) => (id in verbs ? controlWith(id, verbs[id]) : undefined);
const DAY = '2027-02-01';
const plan = () => poamFrom(audit('2027-01-15', Object.fromEntries(Object.keys(verbs).map((id) => [id, 'not-satisfied' as const])))).artifact;
const cases = (poam: PlanOfActionAndMilestones, today = DAY, of = controlOf) => riskCases(poam, { controlOf: of, today });
const caseOf = (poam: PlanOfActionAndMilestones, id: string, today = DAY, of = controlOf): RiskCase => cases(poam, today, of).find((c) => c.controlId === id)!;
const keyOf = (poam: PlanOfActionAndMilestones, id: string) => caseOf(poam, id).key;
const riskFor = (poam: PlanOfActionAndMilestones, id: string) => poam.risks!.find((r) => r.title === `${id} title`)!;
const valid = async (poam: PlanOfActionAndMilestones) => (await checkDocumentCompliance('planOfActionAndMilestones', buildExportDocument('planOfActionAndMilestones', poam))).status;

const later = (poam: PlanOfActionAndMilestones, ids = ['S1'], change: object = {}) =>
  classify(poam, ids.map((id) => keyOf(poam, id)), { kind: 'temporary', reason: 'New firewall in summer.', due: '2027-08-31', day: DAY, ...change });
const never = (poam: PlanOfActionAndMilestones, id = 'S1') => classify(poam, [keyOf(poam, id)], { kind: 'permanent', reason: 'The machine cannot do it.', due: '', day: DAY });
const ANALYSIS = { by: NORA, description: 'An old machine can be taken over.', threats: ['G 0.18', 'G 0.25'], likelihood: 'medium', impact: 'existential', treatment: 'mitigate', measures: 'Own network segment.',
  goals: ['integrity'], inPlace: 'Virus scanner.', impactReason: 'It controls the plant.', residualLikelihood: 'rare', residualImpact: 'existential', due: '' } as const;
const submitted = (poam: PlanOfActionAndMilestones, id = 'S1', change: object = {}) => analyse(never(poam, id), keyOf(poam, id), { ...ANALYSIS, day: DAY, ...change });
const yes = (poam: PlanOfActionAndMilestones, ids = ['S1'], change: object = {}) =>
  approve(poam, ids.map((id) => keyOf(poam, id)), { by: JONAS, until: '2028-01-31', note: '', href: '', day: DAY, controlOf, ...change });

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  _resetComplianceForTests();
});

describe('The level of a risk (TEST-RISK-02)', () => {
  it('is that of the matrix of BSI 200-3, figure 3', () => {
    expect([...IMPACTS].reverse().map((impact) => LIKELIHOODS.map((likelihood) => riskLevel(likelihood, impact)))).toEqual([
      ['medium', 'high', 'very-high', 'very-high'],
      ['medium', 'medium', 'high', 'very-high'],
      ['low', 'low', 'medium', 'high'],
      ['low', 'low', 'low', 'low'],
    ]);
  });
});

describe('Unmet SOLLTE: not yet, or never (TEST-RISK-01)', () => {
  it('asks to classify each open SOLLTE, names each open MUSS, and leaves out the others', () => {
    const poam = plan();
    expect(cases(poam).map((c) => [c.controlId, c.step])).toEqual([['S1', 'classify'], ['S2', 'classify'], ['M', 'inform']]);
    expect(cases(closeItem(poam, keyOf(poam, 'S1'), { proof: 'x', href: '', day: DAY })).map((c) => c.controlId)).toEqual(['S2', 'M']);
  });

  it('says nothing about a control it cannot look up', () => {
    expect(cases(plan(), DAY, () => undefined)).toEqual([]);
  });

  it('classifies several at once as not yet met: reason and day; then the management has to approve', async () => {
    const poam = later(plan(), ['S1', 'S2']);
    expect(caseOf(poam, 'S1')).toMatchObject({ step: 'decide', kind: 'temporary', reason: 'New firewall in summer.', due: '2027-08-31' });
    expect(caseOf(poam, 'S2').step).toBe('decide');
    expect(poamSummary(poam, DAY).open).toBe(5);
    expect(await valid(poam)).toBe('compliant');
  });

  it('keeps a due date that is there and still ahead, and replaces one that has passed', () => {
    const base = plan();
    const dated = withPoamRowPatch(withPoamRowPatch(base, 'S1', { due: '2027-05-01' }), 'S2', { due: '2027-01-20' });
    const poam = later(dated, ['S1', 'S2']);
    expect([caseOf(poam, 'S1').due, caseOf(poam, 'S2').due]).toEqual(['2027-05-01', '2027-08-31']);
  });

  it('takes the new day of a single one, and of those the management sent back, also when the old one is ahead', () => {
    const first = later(plan(), ['S1', 'S2'], { due: '2027-12-31' });
    expect(caseOf(later(first, ['S1'], { due: '2027-03-31' }), 'S1').due).toBe('2027-03-31');
    const returned = sendBack(first, [keyOf(first, 'S1')], { by: JONAS, reason: 'Too late, by March.', day: DAY, controlOf });
    const again = later(returned, ['S1', 'S2'], { due: '2027-03-31' });
    expect([caseOf(again, 'S1'), caseOf(again, 'S2')].map((c) => [c.step, c.due])).toEqual([['decide', '2027-03-31'], ['decide', '2027-12-31']]);
  });

  it('an acceptance taken back while the next one is asked for does not come back', () => {
    const accepted = yes(submitted(plan()));
    const asked = analyse(accepted, keyOf(accepted, 'S1'), { ...ANALYSIS, day: DAY });
    expect(itemState(riskFor(asked, 'S1'), DAY)).toBe('accepted');
    const open = withPoamRowPatch(asked, 'S1', { status: 'open' });
    expect(riskFor(open, 'S1').riskLog!.entries.at(-1)).toMatchObject({ title: 'Open again', statusChange: 'open' });
    const askedAgain = analyse(open, keyOf(open, 'S1'), { ...ANALYSIS, day: DAY });
    expect(itemState(riskFor(askedAgain, 'S1'), DAY)).toBe('open');
  });

  it('refuses a classification without reason, or "not yet" without a day ahead that exists', () => {
    expect(() => later(plan(), ['S1'], { reason: ' ' })).toThrow();
    expect(() => later(plan(), ['S1'], { due: '' })).toThrow();
    expect(() => later(plan(), ['S1'], { due: '2027-02-30' })).toThrow();
    expect(() => later(plan(), ['S1'], { due: '2027-01-31' })).toThrow();
  });

  it('an approved "not yet" stays open and becomes overdue; the approval holds until the due date', async () => {
    const poam = yes(later(plan()), ['S1'], { href: 'https://example.org/decision', note: 'Board of 1 February' });
    expect(caseOf(poam, 'S1')).toMatchObject({ step: 'approved', approval: { by: 'Jonas Berg', until: '2027-08-31', href: 'https://example.org/decision', note: 'Board of 1 February' } });
    expect(poamSummary(poam, DAY)).toMatchObject({ open: 5, accepted: 0 });
    expect(overdueItems(poam, '2027-09-01').map((o) => o.key)).toContain(keyOf(poam, 'S1'));
    expect(caseOf(poam, 'S1', '2027-08-31').step).toBe('approved');
    expect(caseOf(poam, 'S1', '2027-09-01').step).toBe('classify');
    expect(riskFor(poam, 'S1').status).toBe('open');
    expect(riskFor(poam, 'S1').riskLog!.entries.at(-1)).toMatchObject({ loggedBy: [{ partyUuid: JONAS.uuid, roleId: 'authorizing-official' }] });
    expect(poam.metadata.roles).toContainEqual(expect.objectContaining({ id: 'authorizing-official' }));
    expect(await valid(poam)).toBe('compliant');
  });

  it('the approval lapses when the due date moves later or goes, not when it comes earlier', () => {
    const poam = yes(later(plan()));
    expect(caseOf(withPoamRowPatch(poam, 'S1', { due: '2027-09-30' }), 'S1').step).toBe('decide');
    expect(caseOf(withPoamRowPatch(poam, 'S1', { due: '' }), 'S1').step).toBe('classify');
    expect(caseOf(withPoamRowPatch(poam, 'S1', { due: '2027-07-01' }), 'S1').step).toBe('approved');
    expect(caseOf(withPoamRowPatch(poam, 'S1', { status: 'remediating' }), 'S1').step).toBe('approved');
  });

  it('begins anew after the action was closed and opened again', () => {
    const approved = yes(later(plan()));
    const again = withPoamRowPatch(closeItem(approved, keyOf(approved, 'S1'), { proof: 'x', href: '', day: DAY }), 'S1', { status: 'open' });
    expect(caseOf(again, 'S1')).toMatchObject({ step: 'classify' });
    expect(caseOf(again, 'S1').kind).toBeUndefined();
  });
});

describe('Will not be met: analysis, submission, approval (TEST-RISK-01)', () => {
  it('needs a risk analysis, which goes into the fields of OSCAL', async () => {
    expect(caseOf(never(plan()), 'S1')).toMatchObject({ step: 'analyse', kind: 'permanent' });
    const poam = submitted(plan());
    expect(caseOf(poam, 'S1')).toMatchObject({ step: 'decide', kind: 'permanent' });
    const risk = riskFor(poam, 'S1');
    expect(risk.status).toBe('deviation-requested');
    expect(risk.statement).toBe(ANALYSIS.description);
    expect(risk.remediations![0]).toMatchObject({ description: 'Own network segment.', props: [{ name: 'type', value: 'mitigate' }] });
    expect(risk.riskLog!.entries.at(-1)!.loggedBy).toEqual([{ partyUuid: NORA.uuid, roleId: 'risk-owner' }]);
    expect(analysisOf(poam, risk)).toEqual({ by: 'Nora Feldkamp', description: ANALYSIS.description, threats: ['G 0.18', 'G 0.25'], likelihood: 'medium', impact: 'existential', level: 'high', treatment: 'mitigate', measures: 'Own network segment.',
      goals: ['integrity'], inPlace: 'Virus scanner.', impactReason: 'It controls the plant.', residual: { likelihood: 'rare', impact: 'existential', level: 'medium' } });
    expect(await valid(poam)).toBe('compliant');
  });

  it('what remains above the limit of the institution is an exception and needs a reason (ADR-0114)', () => {
    const poam = submitted(plan());
    expect(() => yes(poam, ['S1'], { acceptable: 'low' })).toThrow();
    expect(caseOf(yes(poam, ['S1'], { acceptable: 'low', note: 'No other way.' }), 'S1').step).toBe('approved');
    expect(riskFor(yes(poam, ['S1'], { acceptable: 'low', note: 'x' }), 'S1').riskLog!.entries.at(-1)!.title).toBe('Exception approved by the management');
    expect(caseOf(yes(poam, ['S1'], { acceptable: 'medium' }), 'S1').step).toBe('approved');
  });

  it('replaces its own rating and keeps those of others', () => {
    const base = submitted(plan());
    const foreign = { origin: { actors: [{ type: 'tool', actorUuid: NORA.uuid }] }, facets: [{ name: 'score', system: 'http://www.first.org/cvss/v3.1', value: '7' }] };
    (riskFor(base, 'S1').characterizations as unknown[]).unshift(foreign);
    const poam = analyse(base, keyOf(base, 'S1'), { ...ANALYSIS, likelihood: 'rare', day: DAY });
    expect(riskFor(poam, 'S1').characterizations).toHaveLength(3);
    expect((riskFor(poam, 'S1').characterizations as unknown[])[0]).toEqual(foreign);
    expect(analysisOf(poam, riskFor(poam, 'S1'))!.level).toBe('medium');
  });

  it('refuses an analysis without a person, a description or measures, and one of what is not "never"', () => {
    expect(() => submitted(plan(), 'S1', { by: { ...NORA, name: '' } })).toThrow();
    expect(() => submitted(plan(), 'S1', { description: ' ' })).toThrow();
    expect(() => submitted(plan(), 'S1', { measures: ' ' })).toThrow();
    expect(() => submitted(plan(), 'S1', { treatment: 'accept', measures: '' })).not.toThrow();
    const temporary = later(plan());
    expect(() => analyse(temporary, keyOf(temporary, 'S1'), { ...ANALYSIS, day: DAY })).toThrow();
  });

  it('approved, it counts as accepted until the day; then analysis and approval are due again', async () => {
    const poam = yes(submitted(plan()));
    expect(caseOf(poam, 'S1')).toMatchObject({ step: 'approved', approval: { by: 'Jonas Berg', until: '2028-01-31' }, samePerson: false });
    expect(poamSummary(poam, DAY)).toMatchObject({ open: 4, accepted: 1 });
    // The table of the POA&M shows why, also when the management wrote no note.
    expect(poamRowsOf(poam, () => undefined, DAY).find((r) => r.controlId === 'S1')!.acceptance).toMatchObject({ reason: 'The machine cannot do it.' });
    expect(caseOf(poam, 'S1', '2028-02-01').step).toBe('analyse');
    expect(poamSummary(poam, '2028-02-01')).toMatchObject({ open: 5, accepted: 0, overdue: 1 });
    expect(await valid(poam)).toBe('compliant');
  });

  it('a running approval holds while the next one is asked for', () => {
    const approved = yes(submitted(plan()));
    const renewed = analyse(approved, keyOf(approved, 'S1'), { ...ANALYSIS, day: '2027-12-01' });
    expect(caseOf(renewed, 'S1', '2027-12-01').step).toBe('decide');
    expect(poamSummary(renewed, '2027-12-01').accepted).toBe(1);
    expect(poamSummary(renewed, '2028-02-01').accepted).toBe(0);
  });

  it('shows when the same person submitted and approved', () => {
    expect(caseOf(yes(submitted(plan()), ['S1'], { by: NORA }), 'S1').samePerson).toBe(true);
  });

  it('sent back with a reason, it goes to who has to work on it', () => {
    const never1 = submitted(plan());
    const back = sendBack(never1, [keyOf(never1, 'S1')], { by: JONAS, reason: 'Too vague.', day: DAY, controlOf });
    expect(caseOf(back, 'S1')).toMatchObject({ step: 'analyse', returned: { by: 'Jonas Berg', reason: 'Too vague.' } });
    expect(riskFor(back, 'S1').status).toBe('open');
    const later1 = later(plan());
    const back1 = sendBack(later1, [keyOf(later1, 'S1')], { by: JONAS, reason: 'Sooner.', day: DAY, controlOf });
    expect(caseOf(back1, 'S1')).toMatchObject({ step: 'classify', kind: 'temporary', returned: { reason: 'Sooner.' } });
    expect(caseOf(later(back1), 'S1').step).toBe('decide');
    expect(caseOf(later(back1), 'S1').returned).toBeUndefined();
    expect(() => sendBack(later1, [keyOf(later1, 'S1')], { by: JONAS, reason: ' ', day: DAY, controlOf })).toThrow();
  });

  it('"never" that becomes "not yet" is an open action again', () => {
    const approved = yes(submitted(plan()));
    const poam = later(approved);
    expect(riskFor(poam, 'S1').status).toBe('open');
    expect(caseOf(poam, 'S1')).toMatchObject({ step: 'decide', kind: 'temporary' });
    expect(poamSummary(poam, DAY).accepted).toBe(0);
  });
});

describe('What nobody can approve (TEST-RISK-01)', () => {
  it('never approves a MUSS, also when the SOLLTE became one', () => {
    const was = submitted(plan());
    const must = (id: string) => controlWith(id, 'MUSS');
    expect(() => yes(was, ['S1'], { controlOf: must })).toThrow();
    expect(caseOf(yes(was), 'S1', DAY, must)).toMatchObject({ step: 'inform', voided: true });
    expect(caseOf(yes(later(plan())), 'S1', DAY, must)).toMatchObject({ step: 'inform', voided: true });
    expect(caseOf(plan(), 'M').voided).toBe(false);
    expect(caseOf(yes(was), 'S1').voided).toBe(false);
  });

  it('approves only what waits, with a person, and "never" only until a later day', () => {
    expect(() => yes(plan())).toThrow();
    expect(() => yes(submitted(plan()), ['S1'], { by: { ...JONAS, name: ' ' } })).toThrow();
    expect(() => yes(submitted(plan()), ['S1'], { until: DAY })).toThrow();
    expect(() => yes(later(plan()), ['S1'], { until: '' })).not.toThrow();
  });

  it('a risk accepted before without the management holds, but its analysis and approval are missing', () => {
    const base = plan();
    const poam = acceptRisk(base, keyOf(base, 'S1'), { by: NORA, reason: 'r', until: '2027-12-31', day: DAY });
    expect(caseOf(poam, 'S1')).toMatchObject({ step: 'analyse', withoutManagement: { by: 'Nora Feldkamp', until: '2027-12-31' } });
    expect(poamSummary(poam, DAY).accepted).toBe(1);
    // It can be analysed at once: that it will not be met was decided then.
    const asked = analyse(poam, keyOf(poam, 'S1'), { ...ANALYSIS, day: DAY });
    expect(caseOf(asked, 'S1').step).toBe('decide');
    expect(poamSummary(asked, DAY).accepted).toBe(1);
  });

  it('only a SOLLTE needs the management; elsewhere the risk owner or the management accepts', () => {
    expect(whyNotAcceptable(true, controlWith('X', 'SOLLTE'))).toBe('management');
    expect(whyNotAcceptable(true, controlWith('X', 'KANN'))).toBeUndefined();
    const base = plan();
    const poam = acceptRisk(base, keyOf(base, 'S2'), { by: JONAS, role: 'authorizing-official', reason: 'r', until: '2027-12-31', day: DAY });
    expect(riskFor(poam, 'S2').riskLog!.entries[0]!.loggedBy![0]!.roleId).toBe('authorizing-official');
  });
});

it('works out 1,000 actions in less than a second (TEST-RISK-01)', () => {
  const ids = Array.from({ length: 1000 }, (_, i) => `C${i}`);
  const poam = poamFrom(audit('2027-01-15', Object.fromEntries(ids.map((id) => [id, 'not-satisfied' as const])))).artifact;
  const should = (id: string) => controlWith(id, 'SOLLTE');
  const start = performance.now();
  const all = classify(poam, riskCases(poam, { controlOf: should, today: DAY }).map((c) => c.key), { kind: 'temporary', reason: 'r', due: '2027-08-31', day: DAY });
  const approved = approve(all, riskCases(all, { controlOf: should, today: DAY }).map((c) => c.key), { by: JONAS, until: '', note: '', href: '', day: DAY, controlOf: should });
  expect(riskCases(approved, { controlOf: should, today: DAY }).every((c) => c.step === 'approved')).toBe(true);
  expect(performance.now() - start).toBeLessThan(1000);
});
