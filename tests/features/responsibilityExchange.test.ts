/**
 * Telling people what they are responsible for, and their answers as proposals (ADR-0100): the message, the file, what an answer
 * may do, and files that are not to be trusted. Integration against fake IndexedDB.
 * Decision IDs: ADR-0001, ADR-0100, ADR-0092. Covers TEST-PEOPLE-01.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { loadPeople, savePeople } from '@/data/peopleStore';
import { loadDuties } from '@/data/responsibilityOverview';
import { getImplementationStatus } from '@/models/implementationStatus';
import type { SystemSecurityPlan } from '@/models/ssp';
import { accept } from '@/features/automation/accept';
import { refreshAutomation, useAutomation } from '@/features/automation/store';
import { visibleWorkspace } from '@/features/automation/visible';
import { createBlankSsp } from '@/features/ssps/blank';
import { answerOf, makeRequest, MAX_MAILTO, mailtoLink, proposeAnswers, readExchange, type Answer, type Exchange } from '@/features/responsibilities/exchange';

// adr_refs: ["ADR-0100", "ADR-0092"]
const ERIKA = { uuid: '11111111-1111-4111-8111-111111111111', name: 'Erika Müller & Co', email: 'erika@example.org', roleIds: ['it'] };
const ssps = () => ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');
let uuid: string;

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  await refreshAutomation();
  await savePeople({ roles: [{ id: 'it', title: 'Leitung IT' }], people: [ERIKA] });
  const ssp = createBlankSsp();
  uuid = ssp.uuid;
  ssp.metadata.title = 'Mail';
  ssp.metadata.roles = [{ id: 'it', title: 'Leitung IT' }];
  ssp.systemImplementation.components = [{ uuid: 'aaaaaaaa-0000-4000-8000-000000000001', type: 'this-system', title: 'This system', description: 'x', status: { state: 'operational' } }];
  ssp.controlImplementation.implementedRequirements = [
    { uuid: 'bbbbbbbb-0000-4000-8000-000000000001', controlId: 'A.1', responsibleRoles: [{ roleId: 'it' }] },
    { uuid: 'bbbbbbbb-0000-4000-8000-000000000002', controlId: 'A.2', responsibleRoles: [{ roleId: 'it' }, { roleId: 'other' }], byComponents: [{ uuid: 'cccccccc-0000-4000-8000-000000000001', componentUuid: 'aaaaaaaa-0000-4000-8000-000000000001', description: 'old' }] },
  ];
  await ssps().create({ uuid, type: 'systemSecurityPlan', origin: 'user', artifact: ssp });
});

const request = async () => makeRequest(ERIKA, await loadDuties(), ['Leitung IT']);
const reply = (r: Exchange, answers: Answer[]): Exchange => answerOf(r, new Map(r.items.map((item, i) => [item.id, answers[i]!]).filter(([, a]) => a) as [string, Answer][]));
const open = () => useAutomation.getState().proposals.filter((p) => p.state === 'open');
const stored = async () => (await ssps().get(uuid))!.artifact;
const requirement = async (n: number) => (await stored()).controlImplementation.implementedRequirements[n]!;
const acceptAll = () => accept(open().map((p) => p.id));

describe('telling somebody', () => {
  it('makes a link with a short text; the details are in the file', async () => {
    const link = mailtoLink('erika+isms@example.org', 'Ihre Aufgaben & mehr', 'Hallo\nzeile 2');
    expect(link).toBe('mailto:erika%2Bisms%40example.org?subject=Ihre%20Aufgaben%20%26%20mehr&body=Hallo%0D%0Azeile%202');
    expect(mailtoLink('a@b.c', 's', 'ä'.repeat(5000)).length).toBeLessThanOrEqual(MAX_MAILTO);
    expect(() => new URL(mailtoLink('a@b.c', 's', '😀'.repeat(5000)))).not.toThrow();
  });

  it('writes what the person needs into the file, and nobody else', async () => {
    const r = await request();
    expect(r.items).toHaveLength(2);
    expect(r.items[1]).toMatchObject({ document: { title: 'Mail' }, subject: { kind: 'requirement' }, title: 'A.2', component: { title: 'This system' }, description: 'old' });
    expect(readExchange(JSON.stringify(r))).toEqual(r);
    expect(JSON.stringify(r)).not.toContain('Creator');
  });
});

describe('an answer', () => {
  it('becomes proposals, and changes nothing before somebody accepts', async () => {
    const answered = reply(await request(), [{ decision: 'confirm' }, { decision: 'confirm', status: 'implemented', description: 'done by script' }]);
    expect(await proposeAnswers(answered)).toEqual({ proposed: 3, unknown: 0 });
    expect(open().map((p) => p.kind)).toEqual(['responsibility', 'responsibility', 'implementation']);
    expect(open()[0]).toMatchObject({ source: ERIKA.name });
    expect((await requirement(0)).responsibleRoles).toEqual([{ roleId: 'it' }]);

    await acceptAll();
    expect(useAutomation.getState().proposals.map((p) => p.state)).toEqual(['accepted', 'accepted', 'accepted']);
    expect((await requirement(0)).responsibleRoles).toEqual([{ roleId: 'it', partyUuids: [ERIKA.uuid] }]);
    expect((await requirement(1)).responsibleRoles).toEqual([{ roleId: 'it', partyUuids: [ERIKA.uuid] }, { roleId: 'other' }]);
    const [by] = (await requirement(1)).byComponents!;
    expect([getImplementationStatus(by!), by!.description]).toEqual(['implemented', 'done by script']);
    expect((await stored()).metadata.revisions!.map((r) => r.remarks).join()).toContain(ERIKA.name);
  });

  it('describes a requirement that had no description, at the system itself', async () => {
    await proposeAnswers(reply(await request(), [{ decision: 'confirm', status: 'planned', description: 'next year' }]));
    await acceptAll();
    expect((await requirement(0)).byComponents).toMatchObject([{ componentUuid: 'aaaaaaaa-0000-4000-8000-000000000001', description: 'next year', implementationStatus: { state: 'planned' } }]);
  });

  it('names somebody else, who is then in the list of people', async () => {
    await proposeAnswers(reply(await request(), [{ decision: 'other', other: { name: ' Otto ', email: 'otto@example.org' } }]));
    await acceptAll();
    const otto = (await loadPeople()).people.find((p) => p.name === 'Otto')!;
    expect(otto).toMatchObject({ email: 'otto@example.org', roleIds: [] });
    expect((await requirement(0)).responsibleRoles).toEqual([{ roleId: 'it', partyUuids: [otto.uuid] }]);
  });

  it('declines: the role is open again, the others stay', async () => {
    await proposeAnswers(reply(await request(), [{ decision: 'decline', note: 'moved' }, { decision: 'decline' }]));
    expect(open()[0]).toMatchObject({ reason: 'moved' });
    await acceptAll();
    expect(await requirement(0)).not.toHaveProperty('responsibleRoles');
    expect((await requirement(1)).responsibleRoles).toEqual([{ roleId: 'other' }]);
  });

  it('of one person leaves the duty to the others with the role', async () => {
    const OTTO = { uuid: '22222222-2222-4222-8222-222222222222', name: 'Otto', roleIds: ['it'] };
    await savePeople({ roles: [], people: [ERIKA, OTTO] });
    await proposeAnswers(reply(await request(), [{ decision: 'decline' }, { decision: 'confirm' }]));
    await acceptAll();
    expect((await requirement(0)).responsibleRoles).toEqual([{ roleId: 'it', partyUuids: [OTTO.uuid] }]);
    // Otto was asked before Erika's answer was accepted.
    const asked = makeRequest({ ...ERIKA, ...OTTO }, (await loadDuties()).map((d) => ({ ...d, people: [] })), []);
    expect(await proposeAnswers(reply(asked, [{ decision: 'confirm' }, { decision: 'confirm' }]))).toEqual({ proposed: 1, unknown: 0 });
    await acceptAll();
    expect((await requirement(1)).responsibleRoles![0]!.partyUuids).toEqual([ERIKA.uuid, OTTO.uuid]);
  });

  it('is outdated when the role is gone meanwhile', async () => {
    await proposeAnswers(reply(await request(), [{ decision: 'confirm' }]));
    const ssp = structuredClone(await stored());
    ssp.controlImplementation.implementedRequirements[0]!.responsibleRoles = [{ roleId: 'other' }];
    await ssps().update(uuid, ssp);
    await acceptAll();
    expect(useAutomation.getState().proposals[0]!.state).toBe('outdated');
  });

  it('that says nothing new proposes nothing twice', async () => {
    const r = await request();
    expect(await proposeAnswers(r)).toEqual({ proposed: 0, unknown: 0 });
    const answered = reply(r, [{ decision: 'confirm' }]);
    await proposeAnswers(answered);
    expect(await proposeAnswers(answered)).toEqual({ proposed: 0, unknown: 0 });
  });
});

describe('a file nobody should trust', () => {
  const broken = (change: (r: Record<string, unknown> & { items: Record<string, unknown>[] }) => void) => async () => {
    const r = JSON.parse(JSON.stringify(reply(await request(), [{ decision: 'confirm' }])));
    change(r);
    return () => readExchange(JSON.stringify(r));
  };
  it.each([
    ['another format', broken((r) => (r.format = 'x'))],
    ['a decision TALOS does not know', broken((r) => ((r.items[0]!.answer as Record<string, unknown>).decision = 'delete'))],
    ['a status OSCAL does not know', broken((r) => ((r.items[0]!.answer as Record<string, unknown>).status = '<b>'))],
    ['a kind of subject TALOS does not know', broken((r) => ((r.items[0]!.subject as Record<string, unknown>).kind = 'metadata'))],
    ['fields that are no texts', broken((r) => (r.items[0]!.title = { a: 1 }))],
    ['somebody else without a name', broken((r) => (r.items[0]!.answer = { decision: 'other', other: { name: ' ' } }))],
    ['an address that is none', broken((r) => (r.items[0]!.answer = { decision: 'other', other: { name: 'Otto', email: 'otto' } }))],
    ['too many entries', broken((r) => (r.items = Array(5001).fill(r.items[0])))],
  ])('is refused: %s', async (_, make) => expect(await make()).toThrow());

  it('says so when it comes from a newer version', async () => {
    const r = { ...(await request()), version: 2 };
    expect(() => readExchange(JSON.stringify(r))).toThrow(expect.objectContaining({ code: 'answer-file-newer' }));
  });

  it('cannot change what the person was not asked about', async () => {
    const answered = reply(await request(), [{ decision: 'confirm' }, { decision: 'confirm' }]);
    answered.items[0]!.document.uuid = 'dddddddd-0000-4000-8000-000000000001'; // a document that is not here
    answered.items[1]!.roleId = 'authorizing-official'; // a role nobody assigned
    expect(await proposeAnswers(answered)).toEqual({ proposed: 0, unknown: 2 });
  });

  it('cannot answer for others, nor for somebody this workspace does not know', async () => {
    const answered = reply(await request(), [{ decision: 'confirm' }, { decision: 'confirm' }]);
    answered.items[1]!.roleId = 'other'; // assigned, but not to this person
    expect(await proposeAnswers(answered)).toEqual({ proposed: 1, unknown: 1 });
    expect(await proposeAnswers({ ...answered, person: { uuid: '99999999-9999-4999-8999-999999999999', name: ERIKA.name } })).toEqual({ proposed: 0, unknown: 2 });
  });

  it('is not made of the list of people: programs do not get it', async () => {
    expect(JSON.stringify(await visibleWorkspace({ all: true, ssps: [] }))).not.toContain(ERIKA.email);
  });
});
