/**
 * Who is responsible for what, from all documents, and the gaps (ADR-0099 §6). Decision IDs: ADR-0001, ADR-0099, ADR-0100.
 * Covers TEST-RESP-06.
 */
import { describe, expect, it } from 'vitest';
import bsi from './bsi/grundschutz-plusplus-people-excerpt.json';
import { buildWorkspaceIndex } from '@/data/workspaceIndex';
import type { StoredArtifact } from '@/data/db';
import { dutiesOf, gapsOf, practicesOf, readDuties, rolesInUse, type Workspace } from '@/data/responsibilityOverview';
import { changePlace } from '@/data/responsiblePlaces';
import { parseOscalDocument } from '@/models/envelope';
import { getControlLabel } from '@/models/controlDisplay';
import { indexCatalogControls } from '@/data/catalogResolution';
import { changeResponsible } from '@/models/responsible';
import { personToParty, type Directory } from '@/models/people';
import type { Catalog } from '@/models/catalog';
import type { OscalArtifact, OscalArtifactType } from '@/models/oscalBase';
import type { SystemSecurityPlan } from '@/models/ssp';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import { createBlankSsp } from '@/features/ssps/blank';

// adr_refs: ["ADR-0099", "ADR-0100"]
const catalog = parseOscalDocument<Catalog>(bsi).artifact;
const idOf = (label: string) => [...indexCatalogControls(catalog).values()].find((c) => getControlLabel(c) === label)!.id;
const record = <T extends OscalArtifact>(type: OscalArtifactType, artifact: T): StoredArtifact<T> => ({ uuid: artifact.uuid, type, origin: 'user', createdAt: '', updatedAt: '', artifact });
const index = buildWorkspaceIndex([record('catalog', catalog)], []);

const ERIKA = { uuid: '11111111-1111-4111-8111-111111111111', name: 'Erika', roleIds: ['it'] };
const OTTO = { uuid: '22222222-2222-4222-8222-222222222222', name: 'Otto', roleIds: ['it'] };
const directory: Directory = { roles: [{ id: 'it', title: 'Leitung IT' }], people: [ERIKA, OTTO] };

function ssp(): SystemSecurityPlan {
  const s = createBlankSsp();
  s.metadata.title = 'ISMS';
  s.systemCharacteristics.systemName = 'ISMS';
  s.controlImplementation.implementedRequirements = ['BER.1.1.2', 'BER.3.2', 'BER.4.2', 'PERS.5.3', 'ASST.1.1.2'].map((label) => ({ uuid: `r-${label}`, controlId: idOf(label) }));
  return s;
}
const it_ = { id: 'it', title: 'Leitung IT' };
const assign = (s: SystemSecurityPlan, label: string, people = [] as (typeof ERIKA)[]) =>
  changePlace('systemSecurityPlan', s, { kind: 'requirement', id: `r-${label}` }, (state) => changeResponsible(state, it_, people.map(personToParty), 'roles'));

const poam: PlanOfActionAndMilestones = {
  uuid: 'p', metadata: { title: 'POA&M', version: '1', oscalVersion: '1.2.3', lastModified: '' },
  poamItems: ['open', 'closed', 'mine'].map((k) => ({ uuid: k, title: k, description: '', relatedRisks: [{ riskUuid: `risk-${k}` }] })),
  risks: ['open', 'closed', 'mine'].map((k) => ({
    uuid: `risk-${k}`, title: k, description: '', statement: '', status: k === 'closed' ? 'closed' : 'open', deadline: '2027-01-01T00:00:00Z',
    remediations: [{ uuid: `m-${k}`, lifecycle: 'planned', title: '', description: '', tasks: [{ uuid: `t-${k}`, type: 'action', title: '', ...(k === 'open' ? {} : { responsibleRoles: [{ roleId: 'it' }] }) }] }],
  })),
} as unknown as PlanOfActionAndMilestones;

const workspace = (s: SystemSecurityPlan): Workspace => ({ records: [record('systemSecurityPlan', s), record('planOfActionAndMilestones', poam)], index });

describe('duties', () => {
  const s = assign(assign(ssp(), 'BER.1.1.2'), 'BER.4.2', [ERIKA]);
  const duties = readDuties(workspace(s));

  it('reads them from every document, without what is closed', () => {
    expect(duties.map((d) => [d.subject.kind, d.title, d.people.map((p) => p.name)])).toEqual([
      ['requirement', 'BER.1.1.2 Zuweisung der Aufgaben', []],
      ['requirement', 'BER.4.2 Autorisierung von Berechtigungen', ['Erika']],
      ['poam-item', 'mine', []],
    ]);
    expect(duties[0]).toMatchObject({ practice: 'BER', status: 'unspecified', document: { title: 'ISMS' } });
    expect(duties[2]).toMatchObject({ due: '2027-01-01' });
  });

  it('counts a component that repeats its requirement once, and never as the lead of a practice', () => {
    const twice = ssp();
    const [lead, other] = twice.controlImplementation.implementedRequirements;
    const by = (uuid: string) => [{ uuid, componentUuid: 'c', description: '', responsibleRoles: [{ roleId: 'it' }] }];
    Object.assign(lead!, { responsibleRoles: [{ roleId: 'it' }], byComponents: by('b1') });
    Object.assign(other!, { byComponents: by('b2') });
    const found = readDuties(workspace(twice)).filter((d) => d.controlId);
    expect(found.map((d) => [d.subject.kind, d.leads])).toEqual([['requirement', true], ['by-component', false]]);
  });

  it('gives a person what names them, and what their role has and nobody in particular', () => {
    expect(dutiesOf(ERIKA, duties).map((d) => d.title)).toEqual(['BER.1.1.2 Zuweisung der Aufgaben', 'BER.4.2 Autorisierung von Berechtigungen', 'mine']);
    expect(dutiesOf(OTTO, duties).map((d) => d.title)).toEqual(['BER.1.1.2 Zuweisung der Aufgaben', 'mine']);
    expect(dutiesOf({ ...OTTO, roleIds: [] }, duties)).toEqual([]);
  });

  it('shows each practice with who does its tasks', () => {
    const practices = practicesOf(workspace(s), duties);
    expect(practices.map((p) => [p.key, p.lead.map((d) => d.roleId), p.further, p.missing.map(getControlLabel), p.asksLead])).toEqual([
      ['ASST', [], 0, ['ASST.1.1.2'], true],
      ['PERS', [], 0, [], false],
      ['BER', ['it'], 1, ['BER.3.2'], true],
    ]);
  });

  it('counts roles with what they have, and who has them', () => {
    expect(rolesInUse(duties, directory)).toEqual([{ id: 'it', title: 'Leitung IT', duties: 3, people: ['Erika', 'Otto'] }]);
  });
});

it('survives an SSP that is not finished', () => {
  const draft = { uuid: 'x', metadata: ssp().metadata, importProfile: { href: '' } } as unknown as SystemSecurityPlan;
  const w = workspace(draft);
  expect(readDuties(w).map((d) => d.subject.kind)).toEqual(['poam-item']);
  expect(practicesOf(w, [])).toEqual([]);
  expect(gapsOf(w, [], directory).map((g) => g.kind)).toEqual(['system', 'poam']);
});

describe('gaps', () => {
  it('names what has nobody, and roles nobody has', () => {
    const s = assign(ssp(), 'BER.1.1.2');
    const w = workspace(s);
    const nobody: Directory = { roles: [], people: [] };
    expect(gapsOf(w, readDuties(w), nobody).map((g) => [g.kind, g.count, g.document?.title ?? g.name])).toEqual([
      ['responsibilities', 3, 'ISMS'],
      ['system', 1, 'ISMS'],
      ['poam', 1, 'POA&M'],
      ['role', 2, 'Leitung IT'],
    ]);
    expect(gapsOf(w, readDuties(w), directory).map((g) => g.kind)).not.toContain('role');
  });

  it('claims nothing about controls it does not know', () => {
    const w = { ...workspace(ssp()), index: buildWorkspaceIndex([], []) };
    expect(gapsOf(w, readDuties(w), directory).map((g) => g.kind)).toEqual(['system', 'poam']);
    expect(practicesOf(w, [])).toEqual([]);
  });
});
