/**
 * One field "Responsible" for all documents (ADR-0099 §1): role with or without a person, own roles, known people, and the places
 * that use it. Decision IDs: ADR-0001, ADR-0099, ADR-0100. Covers TEST-RESP-04.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { _resetDbForTests } from '@/data/db';
import { savePeople } from '@/data/peopleStore';
import { changePlace, listOf, placesOf, suggestsImplemented, type ResponsibleSubject } from '@/data/responsiblePlaces';
import { createPoam } from '@/data/poamGeneration';
import { poamRowsOf, withPoamRowPatch } from '@/data/poamRows';
import { createAssessmentResults, withResultRow } from '@/data/assessmentResultsGeneration';
import { changeResponsible, removeResponsible } from '@/models/responsible';
import { personToParty } from '@/models/people';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { StoredArtifact } from '@/data/db';
import type { Control } from '@/models/control';
import type { OscalArtifact } from '@/models/oscalBase';
import type { SystemSecurityPlan } from '@/models/ssp';
import { createBlankSsp } from '@/features/ssps/blank';
import { ResponsibleField, ResponsibleView } from '@/features/shared/responsible/ResponsibleField';

// adr_refs: ["ADR-0099", "ADR-0100"]
const ERIKA = { uuid: '11111111-1111-4111-8111-111111111111', name: 'Erika Muster', email: 'erika@example.org', roleIds: [] };
const OTTO = { ...ERIKA, uuid: '22222222-2222-4222-8222-222222222222', name: 'Otto Beispiel', email: 'otto@example.org' };

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  await savePeople({ roles: [{ id: 'haustechnik', title: 'Haustechnik' }], people: [ERIKA] });
});

const SYSTEM: ResponsibleSubject = { kind: 'system' };
let current: SystemSecurityPlan;
function Harness({ subject = SYSTEM, start }: { subject?: ResponsibleSubject; start: SystemSecurityPlan }) {
  const [ssp, setSsp] = useState(start);
  current = ssp;
  const place = placesOf('systemSecurityPlan', ssp).find((p) => p.subject.kind === subject.kind)!;
  return (
    <>
      <ResponsibleField testId="r" form={place.form} place={subject.kind === 'system' ? 'system' : 'requirement'} metadata={ssp.metadata} value={listOf(place)} onChange={(change) => setSsp((s) => changePlace('systemSecurityPlan', s, place.subject, change))} />
      <ResponsibleView metadata={ssp.metadata} value={listOf(place)} testId="view" />
    </>
  );
}
function ssp(): SystemSecurityPlan {
  const s = createBlankSsp();
  s.controlImplementation.implementedRequirements = [{ uuid: 'r1', controlId: 'A.1' }];
  return s;
}

describe('the field', () => {
  it('takes a role alone, and a person later', async () => {
    const user = userEvent.setup();
    render(<Harness subject={{ kind: 'requirement' }} start={ssp()} />);
    expect(screen.getByTestId('r-add')).toBeDisabled();
    await user.selectOptions(screen.getByTestId('r-role'), 'risk-owner');
    await user.click(screen.getByTestId('r-add'));
    const list = () => current.controlImplementation.implementedRequirements[0]!.responsibleRoles;
    expect(list()).toEqual([{ roleId: 'risk-owner' }]);
    expect(current.metadata.roles).toContainEqual({ id: 'risk-owner', title: 'Risk owner' });
    expect(screen.getByTestId('view')).toHaveTextContent(/^Responsible ?Risk owner$|Risk owner$/);

    await user.selectOptions(screen.getByTestId('r-role'), 'risk-owner');
    await user.click(await screen.findByRole('checkbox', { name: 'Erika Muster' }));
    await user.click(screen.getByTestId('r-add'));
    expect(list()).toEqual([{ roleId: 'risk-owner', partyUuids: [ERIKA.uuid] }]);
    expect(current.metadata.parties).toContainEqual(personToParty(ERIKA));
    expect(screen.getByTestId('view')).toHaveTextContent('Risk owner: Erika Muster');

    await user.click(within(screen.getByTestId('r-item')).getByRole('button'));
    expect(current.controlImplementation.implementedRequirements[0]).not.toHaveProperty('responsibleRoles');
    expect((current.metadata.parties ?? []).map((p) => p.uuid)).not.toContain(ERIKA.uuid);
  });

  it('offers own roles and makes new ones', async () => {
    const user = userEvent.setup();
    render(<Harness start={ssp()} />);
    expect(await screen.findByRole('option', { name: 'Haustechnik' })).toHaveValue('haustechnik');
    await user.selectOptions(screen.getByTestId('r-role'), '+');
    await user.type(screen.getByTestId('r-other'), 'Leitung IT');
    await user.click(screen.getByTestId('r-add'));
    expect(current.systemCharacteristics.responsibleParties).toMatchObject([{ roleId: 'leitung-it' }]);
    expect(current.metadata.roles).toContainEqual({ id: 'leitung-it', title: 'Leitung IT' });
    // OSCAL wants a party: the unit, which is not shown as a person.
    expect(screen.getByTestId('view')).toHaveTextContent(/Leitung IT$/);
    // The same name is the same role.
    await user.selectOptions(screen.getByTestId('r-role'), '+');
    await user.type(screen.getByTestId('r-other'), 'Leitung IT');
    await user.click(screen.getByTestId('r-add'));
    expect(current.systemCharacteristics.responsibleParties).toHaveLength(1);
  });
});

it('adds an assessor to the one there is', async () => {
  const user = userEvent.setup();
  const metadata = { title: '', version: '1', oscalVersion: '1.2.3', lastModified: '', parties: [personToParty(ERIKA), personToParty(OTTO)] };
  const value = [{ roleId: 'assessor', partyUuids: [ERIKA.uuid] }];
  let list: readonly unknown[] | undefined;
  render(<ResponsibleField testId="a" form="parties" place="assessment" metadata={metadata} value={value} onChange={(change) => (list = change({ metadata, list: value }).list)} />);
  expect(screen.getByRole('checkbox', { name: 'Erika Muster' })).toBeChecked();
  await user.click(screen.getByRole('checkbox', { name: 'Otto Beispiel' }));
  await user.click(screen.getByTestId('a-add'));
  expect(list).toEqual([{ roleId: 'assessor', partyUuids: [ERIKA.uuid, OTTO.uuid] }]);
});

describe('places', () => {
  it('leaves a document alone that does not have the place', () => {
    const s = ssp();
    expect(changePlace('systemSecurityPlan', s, { kind: 'component', id: 'gone' }, (state) => state)).toBe(s);
    expect(placesOf('catalog', s as OscalArtifact)).toEqual([]);
  });

  it('suggests "implemented" only for a responsibility somebody has and nobody described', () => {
    const control: Control = { id: 'x', title: 'X', props: [{ name: 'label', value: 'GEB.7.1' }], params: [{ id: 'p', label: 'zuständigen Personen oder Rollen' }], parts: [{ name: 'statement', props: [{ name: 'action_word', value: 'zuweisen' }] }] };
    const requirement = { uuid: 'r', controlId: 'x', responsibleRoles: [{ roleId: 'a' }] };
    expect(suggestsImplemented(requirement, control)).toBe(true);
    expect(suggestsImplemented({ ...requirement, responsibleRoles: [] }, control)).toBe(false);
    expect(suggestsImplemented({ ...requirement, byComponents: [{ uuid: 'b', componentUuid: 'c', description: '', implementationStatus: { state: 'planned' } }] }, control)).toBe(false);
    expect(suggestsImplemented(requirement, { id: 'x', title: 'X' })).toBe(false);
  });
});

const PLAN = {
  uuid: 'aaaaaaaa-0000-4000-8000-000000000001',
  artifact: { uuid: 'aaaaaaaa-0000-4000-8000-000000000001', metadata: { title: 'P', version: '1', oscalVersion: '1.2.3', lastModified: '' }, importSsp: { href: '' }, reviewedControls: { controlSelections: [{ includeControls: [{ controlId: 'A.1' }, { controlId: 'A.2' }] }] } },
} as unknown as StoredArtifact<AssessmentPlan>;
const record = (state: 'satisfied' | 'not-satisfied') => ({ state, evidence: 'e', evidenceHref: '', date: '2026-12-01', title: 'A' });

it('names the assessor at every result, but not at what a tool found', () => {
  let ar = withResultRow(createAssessmentResults({ plan: PLAN, title: 'R' }), 'A.1', record('satisfied'));
  const tool = [{ actors: [{ type: 'tool', actorUuid: OTTO.uuid }] }];
  ar.results[0]!.findings![0]!.origins = tool;
  const assess = (person: typeof ERIKA) => changePlace('assessmentResults', ar, { kind: 'assessment' }, (s) => changeResponsible(s, { id: 'assessor', title: 'Assessor' }, [personToParty(person)], 'parties'));
  ar = assess(ERIKA);
  const by = (p: typeof ERIKA) => [{ actors: [{ type: 'party', actorUuid: p.uuid, roleId: 'assessor' }] }];
  expect(ar.results[0]!.observations![0]!.origins).toEqual(by(ERIKA));
  expect(ar.results[0]!.findings![0]!.origins).toEqual(tool);
  ar = withResultRow(ar, 'A.2', record('not-satisfied'));
  expect(ar.results[0]!.findings!.at(-1)!.origins).toEqual(by(ERIKA));
  ar = assess(OTTO);
  expect(ar.results[0]!.findings!.at(-1)!.origins).toEqual(by(OTTO));
  expect(ar.metadata.parties!.map((p) => p.uuid)).toEqual([OTTO.uuid]);
  ar = changePlace('assessmentResults', ar, { kind: 'assessment' }, (s) => removeResponsible(s, 'assessor'));
  expect(ar.results[0]!.observations![0]).not.toHaveProperty('origins');
});

describe('the owner of a POA&M item', () => {
  const results = () => {
    const artifact = withResultRow(createAssessmentResults({ plan: PLAN, title: 'R' }), 'A.1', record('not-satisfied'));
    return createPoam({ results: { uuid: artifact.uuid, artifact } as never, title: 'X', factsOf: () => undefined }).poam;
  };
  const rowOf = (p: ReturnType<typeof results>) => poamRowsOf(p, () => undefined)[0]!;

  it('keeps everybody and the remarks when something else changes', () => {
    const poam = changePlace('planOfActionAndMilestones', withPoamRowPatch(results(), 'A.1', { ownerRole: 'risk-owner', ownerRoleTitle: 'Risk owner' }), { kind: 'poam-item', id: rowOf(results()).key }, (s) => s);
    const key = rowOf(poam).key;
    const both = changePlace('planOfActionAndMilestones', poam, { kind: 'poam-item', id: key }, (s) => changeResponsible({ ...s, list: [{ roleId: 'risk-owner', remarks: 'kept' }] }, { id: 'risk-owner', title: 'Risk owner' }, [personToParty(ERIKA), personToParty(OTTO)], 'roles'));
    const [place] = placesOf('planOfActionAndMilestones', withPoamRowPatch(both, 'A.1', { due: '2027-01-01', status: 'open' }));
    expect(listOf(place!)).toEqual([{ roleId: 'risk-owner', remarks: 'kept', partyUuids: [ERIKA.uuid, OTTO.uuid] }]);
  });

  it('is a role, a person, or a person in a role; the person is the one from the list', () => {
    let poam = withPoamRowPatch(results(), 'A.1', { ownerRole: 'risk-owner', ownerRoleTitle: 'Risk owner' });
    expect(rowOf(poam)).toMatchObject({ owner: '', ownerRole: 'risk-owner' });
    poam = withPoamRowPatch(poam, 'A.1', { owner: ERIKA.name, ownerParty: personToParty(ERIKA) });
    expect(rowOf(poam)).toMatchObject({ owner: ERIKA.name, ownerRole: 'risk-owner' });
    expect(poam.metadata.parties!.map((p) => p.uuid)).toEqual([ERIKA.uuid]);
    // A change of something else keeps both; without a role the item stays with the person.
    poam = withPoamRowPatch(poam, 'A.1', { due: '2027-01-01' });
    expect(rowOf(poam)).toMatchObject({ owner: ERIKA.name, ownerRole: 'risk-owner' });
    poam = withPoamRowPatch(poam, 'A.1', { ownerRole: '' });
    expect(rowOf(poam)).toMatchObject({ owner: ERIKA.name, ownerRole: '' });
    expect(withPoamRowPatch(poam, 'A.1', { owner: '' }).metadata).not.toHaveProperty('parties');
  });
});
