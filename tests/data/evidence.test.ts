/**
 * Who found it out, and how (ADR-0058 §2, amended v0.58.0): the method really used, the tool as origin, and nothing of a finding from
 * elsewhere lost when a row is edited. Who assesses a control they implement themselves is named (BSI PERS.2.3.3).
 * Decision IDs: ADR-0001, ADR-0058, ADR-0099, ADR-0100. Covers TEST-EVID-01.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { assessorConflicts } from '@/data/assessorConflicts';
import { createAssessmentResults, resultRowsOf, withAssessors, withResultRow, type RowRecord } from '@/data/assessmentResultsGeneration';
import { _resetComplianceForTests, checkDocumentCompliance } from '@/data/complianceCheck';
import { _resetDbForTests } from '@/data/db';
import { parseOscalUpload } from '@/data/fileIo';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { AssessmentResults } from '@/models/assessmentResults';
import { buildExportDocument } from '@/models/exportDocument';
import type { SystemSecurityPlan } from '@/models/ssp';

const blank = () => createAssessmentResults({ plan: parseOscalUpload<AssessmentPlan>(readFileSync(join(__dirname, 'assessment-plan-minimal.json'), 'utf-8')).record, title: 'R' });
const record = (change: Partial<RowRecord> = {}): RowRecord => ({ state: 'satisfied', evidence: 'ok', evidenceHref: '', date: '2027-01-15', title: 'IA-5', ...change });
const row = (ar: AssessmentResults) => resultRowsOf(ar).find((r) => r.controlId === 'IA-5')!;
const valid = async (ar: AssessmentResults) => (await checkDocumentCompliance('assessmentResults', buildExportDocument('assessmentResults', ar))).status;

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  _resetComplianceForTests();
});

describe('Evidence (TEST-EVID-01)', () => {
  it('starts with the planned method and keeps the one that was really used', () => {
    let ar = withResultRow(blank(), 'IA-5', record());
    expect(row(ar)).toMatchObject({ methods: ['EXAMINE'], used: ['EXAMINE'] });
    ar = withResultRow(ar, 'IA-5', record({ methods: ['TEST', 'INTERVIEW'] }));
    ar = withResultRow(ar, 'IA-5', record({ evidence: 'changed' }));
    expect(row(ar)).toMatchObject({ methods: ['EXAMINE'], used: ['TEST', 'INTERVIEW'], evidence: 'changed' });
    expect(row(withResultRow(ar, 'IA-5', record({ methods: [] }))).used).toEqual(['UNKNOWN']);
  });

  it('names the tool as origin, once in the document; editing the row keeps it', async () => {
    let ar = withResultRow(blank(), 'IA-5', record({ tool: 'openscap 1.4', methods: ['TEST'] }));
    ar = withResultRow(ar, 'AC-2', record({ tool: 'openscap 1.4' }));
    const [result] = ar.results;
    const components = (result!.localDefinitions as { components: { uuid: string; title: string }[] }).components;
    expect(components.map((c) => c.title)).toEqual(['openscap 1.4']);
    expect(result!.observations![0]!.origins).toEqual([{ actors: [{ type: 'tool', actorUuid: components[0]!.uuid }] }]);
    expect(result!.findings![0]!.origins).toEqual(result!.observations![0]!.origins);
    ar = withResultRow(ar, 'IA-5', record({ evidence: 'read again' }));
    expect(row(ar)).toMatchObject({ tool: 'openscap 1.4', used: ['TEST'], evidence: 'read again' });
    const assessed = structuredClone(ar);
    assessed.metadata.parties = [{ uuid: 'aaaaaaaa-0000-4000-8000-000000000001', type: 'person', name: 'Ines' }];
    assessed.metadata.responsibleParties = [{ roleId: 'assessor', partyUuids: ['aaaaaaaa-0000-4000-8000-000000000001'] }];
    expect(row(withAssessors(ar, assessed)).tool).toBe('openscap 1.4');
    expect(await valid(ar)).toBe('compliant');
  });

  it('another outcome takes the observations per objective with it, but none from elsewhere', async () => {
    const objective = (id: string, state: 'satisfied' | 'not-satisfied') => ({ id, state, evidence: 'seen', methods: ['TEST'] });
    const ar = withResultRow(blank(), 'IA-5', record({ state: 'not-satisfied', objectives: [objective('a', 'not-satisfied'), objective('b', 'satisfied')] } as Partial<RowRecord>));
    const elsewhere = { uuid: 'bbbbbbbb-0000-4000-8000-000000000001', title: 'a', description: 'not-satisfied: their own', methods: ['TEST'], collected: '2027-01-10T00:00:00Z' };
    ar.results[0]!.observations!.push(elsewhere);
    ar.results[0]!.findings![0]!.relatedObservations!.push({ observationUuid: elsewhere.uuid });
    // The same outcome: they still say why.
    expect(withResultRow(ar, 'IA-5', record({ state: 'not-satisfied', evidence: 'typo' })).results[0]!.observations).toHaveLength(4);
    const fixed = withResultRow(ar, 'IA-5', record());
    const [result] = fixed.results;
    expect(result!.observations!.map((o) => o.description)).toEqual(['ok', 'not-satisfied: their own']);
    expect(result!.findings![0]!.relatedObservations!.map((r) => r.observationUuid)).toEqual(result!.observations!.map((o) => o.uuid));
    expect(await valid(fixed)).toBe('compliant');
  });

  it('keeps what a document from elsewhere says beside the fields of the row', async () => {
    const ar = withResultRow(blank(), 'IA-5', record({ evidenceHref: 'https://a.example/1' }));
    const [result] = ar.results;
    const [observation] = result!.observations!;
    Object.assign(observation!, { remarks: 'seen twice', types: ['finding'], expires: '2028-01-01T00:00:00Z' });
    observation!.relevantEvidence!.push({ href: 'https://a.example/2', description: 'second' });
    result!.observations!.push({ uuid: 'bbbbbbbb-0000-4000-8000-000000000001', description: 'another', methods: ['TEST'], collected: '2027-01-10T00:00:00Z' });
    result!.findings![0]!.relatedObservations!.push({ observationUuid: 'bbbbbbbb-0000-4000-8000-000000000001' });
    result!.findings![0]!.remarks = 'note';
    const next = withResultRow(ar, 'IA-5', record({ state: 'not-satisfied', evidence: 'new', evidenceHref: 'https://a.example/3' }));
    const [edited] = next.results;
    expect(edited!.observations![0]).toMatchObject({ remarks: 'seen twice', types: ['finding'], expires: '2028-01-01T00:00:00Z', relevantEvidence: [{ href: 'https://a.example/3' }, { href: 'https://a.example/2', description: 'second' }] });
    expect(edited!.observations).toHaveLength(2);
    expect(edited!.findings![0]).toMatchObject({ remarks: 'note', relatedObservations: [{ observationUuid: observation!.uuid }, { observationUuid: 'bbbbbbbb-0000-4000-8000-000000000001' }] });
    expect(await valid(next)).toBe('compliant');
  });
});

describe('Assessing what one implements oneself (TEST-EVID-01)', () => {
  const INES = { uuid: 'aaaaaaaa-0000-4000-8000-000000000001', type: 'person' as const, name: 'Ines Okoye' };
  const results = (parties = [INES]) => {
    const ar = withResultRow(blank(), 'IA-5', record());
    ar.metadata.parties = parties;
    ar.metadata.responsibleParties = [{ roleId: 'assessor', partyUuids: parties.map((p) => p.uuid) }];
    return ar;
  };
  const by = (change: object, parties: object[] = [INES]) =>
    ({
      metadata: { title: 'S', version: '1', oscalVersion: '1.2.3', roles: [{ id: 'maintainer', title: 'Maintainer' }], parties },
      systemImplementation: { components: [{ uuid: 'c1', title: 'C', type: 'software', description: '', status: { state: 'operational' }, ...('component' in change ? { responsibleRoles: change.component } : {}) }] },
      controlImplementation: { description: '', implementedRequirements: [{ uuid: 'r', controlId: 'IA-5', byComponents: [{ uuid: 'b', componentUuid: 'c1', description: '' }], ...change }] },
    }) as unknown as SystemSecurityPlan;
  const none = { roles: [], people: [] };
  const role = [{ roleId: 'maintainer', partyUuids: [INES.uuid] }];

  it('finds them at the requirement and at the component that implements it', () => {
    expect(assessorConflicts(results(), by({ responsibleRoles: role }), none)).toEqual([{ name: 'Ines Okoye', controlIds: ['IA-5'] }]);
    expect(assessorConflicts(results(), by({ component: role }), none)).toEqual([{ name: 'Ines Okoye', controlIds: ['IA-5'] }]);
  });

  it('knows a person by name where the documents gave them another uuid, and by a role that names nobody', () => {
    const other = { ...INES, uuid: 'aaaaaaaa-0000-4000-8000-000000000009' };
    expect(assessorConflicts(results(), by({ responsibleRoles: [{ roleId: 'maintainer', partyUuids: [other.uuid] }] }, [other]), none)).toHaveLength(1);
    // … and by uuid when the name was changed since.
    expect(assessorConflicts(results(), by({ responsibleRoles: role }, [{ ...INES, name: 'Ines Berg' }]), none)).toHaveLength(1);
    const people = { roles: [], people: [{ uuid: INES.uuid, name: INES.name, roleIds: ['maintainer'] }] };
    expect(assessorConflicts(results(), by({ responsibleRoles: [{ roleId: 'maintainer' }] }), people)).toHaveLength(1);
  });

  it('says nothing about others, about controls that were not assessed, or without an assessor', () => {
    const max = { uuid: 'aaaaaaaa-0000-4000-8000-000000000002', type: 'person' as const, name: 'Max' };
    expect(assessorConflicts(results([max]), by({ responsibleRoles: role }), none)).toEqual([]);
    expect(assessorConflicts(withResultRow(results(), 'IA-5', record({ state: 'not-assessed' })), by({ responsibleRoles: role }), none)).toEqual([]);
    expect(assessorConflicts(blank(), by({ responsibleRoles: role }), none)).toEqual([]);
  });
});
