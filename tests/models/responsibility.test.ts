/**
 * Roles, people and who is responsible (ADR-0099): the ids OSCAL names, ids of our own, and changing a list of responsible
 * roles or parties together with the metadata it points into. Decision IDs: ADR-0001, ADR-0099, ADR-0040. Covers TEST-RESP-01.
 */
import { describe, expect, it } from 'vitest';
import { newRoleId, OSCAL_ROLES, rolesFor } from '@/models/roles';
import { changeResponsible, namesOf, removeResponsible, applyResponsible, withoutParty, withoutRole, type Responsible } from '@/models/responsible';
import { findPerson, parseDirectory, personToParty, withPerson, withoutPerson, type Directory } from '@/models/people';
import type { Metadata, OscalArtifact } from '@/models/oscalBase';

// adr_refs: ["ADR-0099", "ADR-0040"]
const metadata: Metadata = { title: 'T', version: '1', oscalVersion: '1.2.3', lastModified: '2026-12-24T00:00:00Z' };
const ERIKA = { uuid: '11111111-1111-4111-8111-111111111111', name: 'Erika Muster', email: 'erika@example.org', roleIds: ['asset-owner'] };
const OTTO = { uuid: '22222222-2222-4222-8222-222222222222', name: 'Otto Beispiel', roleIds: [] };

describe('roles', () => {
  it('offers the ids of OSCAL for the place, and a risk owner', () => {
    expect(rolesFor('system')).toEqual(expect.arrayContaining(['system-owner', 'authorizing-official', 'information-system-security-officer']));
    expect(rolesFor('component')).toEqual(expect.arrayContaining(['asset-owner', 'maintainer', 'provider']));
    expect(rolesFor('requirement')).toContain('risk-owner');
    expect(rolesFor('assessment')).toEqual(['assessor']);
    expect(new Set(OSCAL_ROLES).size).toBe(OSCAL_ROLES.length);
  });

  it.each([
    ['Leitung IT-Betrieb', [], 'leitung-it-betrieb'],
    ['Schlüsselverwaltung & Größe', [], 'schluesselverwaltung-groesse'],
    ['2nd Level', [], 'role-2nd-level'],
    ['Haustechnik', ['haustechnik'], 'haustechnik-2'],
    ['総務', [], 'role'],
  ])('makes a token of "%s"', (title, taken, id) => expect(newRoleId(title, taken)).toBe(id));
});

describe('a responsible role', () => {
  const role = { id: 'asset-owner', title: 'Asset owner' };

  it('may stand without a person, where OSCAL allows it', () => {
    const { list, metadata: md } = changeResponsible({ metadata, list: undefined }, role, [], 'roles');
    expect(list).toEqual([{ roleId: 'asset-owner' }]);
    expect(md.roles).toEqual([role]);
    expect(md.parties).toBeUndefined();
  });

  it('brings the person into the document, once', () => {
    const party = personToParty(ERIKA);
    const first = changeResponsible({ metadata, list: undefined }, role, [party], 'roles');
    const second = changeResponsible(first, role, [party], 'roles');
    expect(second.list).toEqual([{ roleId: 'asset-owner', partyUuids: [ERIKA.uuid] }]);
    expect(second.metadata.parties).toEqual([{ uuid: ERIKA.uuid, type: 'person', name: 'Erika Muster', emailAddresses: ['erika@example.org'] }]);
  });

  it('names the unit that has the role where OSCAL requires a party', () => {
    const { list, metadata: md } = changeResponsible({ metadata, list: undefined }, role, [], 'parties');
    expect(md.parties).toEqual([{ uuid: expect.any(String), type: 'organization', name: 'Asset owner' }]);
    expect(list).toEqual([{ roleId: 'asset-owner', partyUuids: [md.parties![0]!.uuid] }]);
    expect(namesOf({ metadata: md, list }, 'asset-owner')).toEqual([]); // nobody was named
    // The person takes the place of the unit.
    const named = changeResponsible({ metadata: md, list }, role, [personToParty(ERIKA)], 'parties');
    expect(named.list[0]!.partyUuids).toEqual([ERIKA.uuid]);
    expect(named.metadata.parties).toHaveLength(1);
  });

  it('keeps props, links and remarks of others, and the other roles', () => {
    const list: Responsible[] = [{ roleId: 'provider' }, { roleId: 'asset-owner', remarks: 'kept', props: [{ name: 'x', value: 'y' }] }];
    expect(changeResponsible({ metadata, list }, role, [], 'roles').list).toEqual(list);
  });

  it('goes with the person nobody else needs, and stays valid', () => {
    const doc = { uuid: 'd', metadata, list: undefined } as OscalArtifact & { list?: Responsible[] };
    const read = (d: typeof doc) => d.list;
    const write = (d: typeof doc, list: Responsible[] | undefined) => {
      if (list) d.list = list;
      else delete d.list;
    };
    const named = applyResponsible(doc, read, write, (state) => changeResponsible(state, role, [personToParty(ERIKA)], 'roles'));
    expect(named.metadata.parties).toHaveLength(1);
    const gone = applyResponsible(named, read, write, (state) => removeResponsible(state, 'asset-owner'));
    expect(gone).not.toHaveProperty('list');
    expect(gone.metadata).not.toHaveProperty('parties');
    expect(gone.metadata.roles).toEqual([role]); // a role may be used by a person's reading of the document
    // A party that has another task stays.
    const creator = { ...named, metadata: { ...named.metadata, responsibleParties: [{ roleId: 'creator', partyUuids: [ERIKA.uuid] }] } };
    expect(applyResponsible(creator, read, write, (state) => removeResponsible(state, 'asset-owner')).metadata.parties).toHaveLength(1);
  });
});

it('forgets a party or role everywhere in the document', () => {
  const doc = {
    uuid: 'd',
    metadata: { ...metadata, roles: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }], parties: [personToParty(ERIKA), personToParty(OTTO)], responsibleParties: [{ roleId: 'a', partyUuids: [ERIKA.uuid] }] },
    components: [{ responsibleRoles: [{ roleId: 'a', partyUuids: [ERIKA.uuid] }, { roleId: 'b', partyUuids: [ERIKA.uuid, OTTO.uuid] }] }],
  };
  const noErika = withoutParty(doc, ERIKA.uuid);
  expect(JSON.stringify(noErika)).not.toContain(ERIKA.uuid);
  expect(noErika.components[0]!.responsibleRoles).toEqual([{ roleId: 'a' }, { roleId: 'b', partyUuids: [OTTO.uuid] }]);
  const noA = withoutRole(doc, 'a');
  expect(noA.metadata.roles).toEqual([{ id: 'b', title: 'B' }]);
  expect(noA.components[0]!.responsibleRoles!.map((r) => r.roleId)).toEqual(['b']);
});

describe('the list of people', () => {
  const directory: Directory = { roles: [{ id: 'haustechnik', title: 'Haustechnik' }], people: [ERIKA, OTTO] };

  it('finds a person by uuid, e-mail address or name', () => {
    expect(findPerson(directory, 'ERIKA@example.org')?.uuid).toBe(ERIKA.uuid);
    expect(findPerson(directory, ' erika muster ')?.uuid).toBe(ERIKA.uuid);
    expect(findPerson(directory, 'nobody')).toBeUndefined();
  });

  it('does not guess between two of the same name', () => {
    expect(findPerson({ ...directory, people: [ERIKA, { ...ERIKA, uuid: OTTO.uuid, email: 'other@example.org' }] }, 'Erika Muster')).toBeUndefined();
  });

  it('changes and removes one without the others', () => {
    expect(withPerson(directory, { ...OTTO, name: 'Otto B.' }).people.map((p) => p.name)).toEqual(['Erika Muster', 'Otto B.']);
    expect(withoutPerson(directory, ERIKA.uuid).people).toEqual([OTTO]);
  });

  it('reads a list from a file, and refuses what is none', () => {
    expect(parseDirectory(JSON.stringify(directory))).toEqual(directory);
    for (const bad of ['x', '[]', '{"people":[{"name":"x"}]}', '{"roles":[{"id":1}],"people":[]}']) expect(() => parseDirectory(bad)).toThrow();
  });
});
