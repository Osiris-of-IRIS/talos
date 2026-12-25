/**
 * Decisions about an action (ADR-0101): closing needs proof, accepting a risk needs a person, a reason and an end; both stand in the
 * risk log. An accepted risk is neither open nor overdue until its end; then it is both. A control that BSI says MUSS cannot be
 * accepted, nor one TALOS cannot look up. Decision IDs: ADR-0001, ADR-0101, ADR-0059. Covers TEST-ACT-01.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { _resetComplianceForTests, checkDocumentCompliance } from '@/data/complianceCheck';
import { acceptRisk, closeItem, whyNotAcceptable } from '@/data/poamDecisions';
import { overdueItems, poamRowsOf, poamSummary, withPoamRowPatch } from '@/data/poamRows';
import { buildExportDocument } from '@/models/exportDocument';
import type { Control } from '@/models/control';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import { audit, poamFrom } from './actionFixtures';

const ERIKA = { uuid: 'eeeeeeee-0000-4000-8000-000000000001', type: 'person' as const, name: 'Erika Mustermann' };
const plan = () => poamFrom(audit('2027-01-15', { A: 'not-satisfied', B: 'not-satisfied' })).artifact;
const row = (poam: PlanOfActionAndMilestones, id: string, today: string) => poamRowsOf(poam, () => undefined, today).find((r) => r.controlId === id)!;
const riskOf = (poam: PlanOfActionAndMilestones, i: number) => poam.risks!.find((r) => r.uuid === poam.poamItems[i]!.relatedRisks![0]!.riskUuid)!;
const valid = async (poam: PlanOfActionAndMilestones) => (await checkDocumentCompliance('planOfActionAndMilestones', buildExportDocument('planOfActionAndMilestones', poam))).status;

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  _resetComplianceForTests();
});

describe('Decisions about an action (TEST-ACT-01)', () => {
  it('closes with proof: text and link stand in the risk log, the remediation is completed', async () => {
    const before = plan();
    const poam = closeItem(before, 'A', { proof: 'Passwords changed.', href: 'https://example.org/ticket/1', day: '2027-02-01' });
    expect(row(poam, 'A', '2027-02-02')).toMatchObject({ status: 'closed', state: 'closed' });
    expect(row(poam, 'B', '2027-02-02').state).toBe('open');
    const risk = riskOf(poam, 0);
    expect(risk.riskLog!.entries).toEqual([
      expect.objectContaining({ statusChange: 'closed', start: '2027-02-01T00:00:00Z', description: 'Passwords changed.', links: [{ href: 'https://example.org/ticket/1', rel: 'evidence' }] }),
    ]);
    expect(risk.remediations![0]!.lifecycle).toBe('completed');
    expect(riskOf(before, 0).status).toBe('open');
    expect(await valid(poam)).toBe('compliant');
  });

  it('refuses to close without proof; a link alone is enough', () => {
    expect(() => closeItem(plan(), 'A', { proof: ' ', href: ' ', day: '2027-02-01' })).toThrow();
    expect(row(closeItem(plan(), 'A', { proof: '', href: 'https://example.org/x', day: '2027-02-01' }), 'A', '2027-02-02').state).toBe('closed');
  });

  it('accepts a risk until a day: not open and not overdue, then both', async () => {
    const late = withPoamRowPatch(plan(), 'A', { due: '2027-02-01' });
    expect(poamSummary(late, '2027-03-01')).toEqual({ total: 2, closed: 0, accepted: 0, open: 2, overdue: 1 });
    const poam = acceptRisk(late, 'A', { by: ERIKA, reason: 'Replaced in summer.', until: '2027-08-31', day: '2027-03-01' });
    expect(row(poam, 'A', '2027-08-31')).toMatchObject({ status: 'deviation-approved', state: 'accepted', acceptance: { until: '2027-08-31', by: 'Erika Mustermann', reason: 'Replaced in summer.' } });
    expect(poamSummary(poam, '2027-08-31')).toEqual({ total: 2, closed: 0, accepted: 1, open: 1, overdue: 0 });
    expect(overdueItems(poam, '2027-08-31')).toEqual([]);
    expect(row(poam, 'A', '2027-09-01').state).toBe('open');
    expect(poamSummary(poam, '2027-09-01')).toEqual({ total: 2, closed: 0, accepted: 0, open: 2, overdue: 1 });
    expect(overdueItems(poam, '2027-09-01')).toEqual([{ key: poam.poamItems[0]!.uuid, due: '2027-08-31' }]);
    expect(poam.metadata.roles).toContainEqual(expect.objectContaining({ id: 'risk-owner' }));
    expect(poam.metadata.parties).toContainEqual(ERIKA);
    expect(riskOf(poam, 0).riskLog!.entries[0]!.loggedBy).toEqual([{ partyUuid: ERIKA.uuid, roleId: 'risk-owner' }]);
    expect(await valid(poam)).toBe('compliant');
  });

  it('refuses an acceptance without a person, a reason or a later day that exists', () => {
    const accept = (change: object) => () => acceptRisk(plan(), 'A', { by: ERIKA, reason: 'r', until: '2027-08-31', day: '2027-03-01', ...change });
    expect(accept({})).not.toThrow();
    expect(accept({ by: { ...ERIKA, name: ' ' } })).toThrow();
    expect(accept({ reason: ' ' })).toThrow();
    expect(accept({ until: '2027-03-01' })).toThrow();
    expect(accept({ until: '2027-02-31' })).toThrow();
  });

  it('renews an acceptance: the last one counts', () => {
    const once = acceptRisk(plan(), 'A', { by: ERIKA, reason: 'one', until: '2027-08-31', day: '2027-03-01' });
    const twice = acceptRisk(once, 'A', { by: ERIKA, reason: 'two', until: '2028-08-31', day: '2027-03-01' });
    expect(row(twice, 'A', '2027-12-01').acceptance).toMatchObject({ until: '2028-08-31', reason: 'two' });
    expect(riskOf(twice, 0).riskLog!.entries).toHaveLength(2);
  });

  it('counts "deviation-approved" from elsewhere, without an end, as open', () => {
    const poam = withPoamRowPatch(plan(), 'A', { status: 'deviation-approved', due: '2027-02-01' });
    expect(row(poam, 'A', '2027-03-01').state).toBe('open');
    expect(poamSummary(poam, '2027-03-01').overdue).toBe(1);
  });

  it('notes in the log when a closed or accepted action is open again', () => {
    const closed = closeItem(plan(), 'A', { proof: 'x', href: '', day: '2027-02-01' });
    const open = withPoamRowPatch(closed, 'A', { status: 'open' });
    expect(riskOf(open, 0).riskLog!.entries.map((e) => e.statusChange)).toEqual(['closed', 'open']);
    expect(riskOf(open, 0).remediations![0]!.lifecycle).toBe('planned');
    // An owner or due date is no decision.
    expect(riskOf(withPoamRowPatch(closed, 'A', { due: '2027-05-01' }), 0).riskLog!.entries).toHaveLength(1);
  });

  it('never lets a MUSS be accepted, nor a control it cannot look up', () => {
    const control = (verb?: string): Control => ({ id: 'X', title: 'X', parts: [{ name: 'statement', prose: '', ...(verb ? { props: [{ name: 'modal_verb', value: verb }] } : {}) }] });
    expect(whyNotAcceptable(true, control('MUSS'))).toBe('must');
    expect(whyNotAcceptable(true, control('SOLLTE'))).toBe('management'); // ADR-0103
    expect(whyNotAcceptable(true, control())).toBeUndefined(); // NIST and ISO have no modal verb
    expect(whyNotAcceptable(true, undefined)).toBe('unknown-control');
    expect(whyNotAcceptable(false, undefined)).toBeUndefined(); // an item from elsewhere that names no control
  });
});
