/**
 * Which parameters of a control name people, and which of those make them responsible (ADR-0099 §3): checked against every such
 * parameter of BSI's Grundschutz++ (2026-12-18) and against NIST's policy controls. Decision IDs: ADR-0001, ADR-0099.
 * Covers TEST-RESP-02.
 */
import { describe, expect, it } from 'vitest';
import bsi from '../data/bsi/grundschutz-plusplus-people-excerpt.json';
import nist from '../data/nist-people-excerpt.json';
import { parseOscalDocument } from '@/models/envelope';
import { indexCatalogControls, uniqueCatalogControlEntries } from '@/data/catalogResolution';
import type { Catalog } from '@/models/catalog';
import { getControlLabel } from '@/models/controlDisplay';
import { peopleParamsOf, responsibilityRows, practiceTitles, type PeopleKind } from '@/models/peopleParams';

// adr_refs: ["ADR-0099"]
const load = (json: unknown) => parseOscalDocument<Catalog>(json).artifact;
const controlsOf = (catalog: Catalog) => uniqueCatalogControlEntries(indexCatalogControls(catalog)).map(([, c]) => c);
const bsiCatalog = load(bsi);
const nistCatalog = load(nist);

const labels = (kind: PeopleKind) =>
  controlsOf(bsiCatalog).flatMap((c) => peopleParamsOf(c).filter((p) => p.kind === kind).map(() => getControlLabel(c)));

describe('BSI', () => {
  it('has 42 parameters that name people; 38 of them make somebody responsible', () => {
    expect(controlsOf(bsiCatalog).flatMap(peopleParamsOf)).toHaveLength(42);
    expect(labels('lead')).toHaveLength(14);
    expect(labels('lead').every((l) => l.endsWith('.1.1.2'))).toBe(true);
    expect(labels('roles')).toEqual(['GC.9.1.1']);
    expect(labels('officer')).toEqual(['GC.9.1.1.1']);
    expect(labels('within').sort()).toEqual(
      ['ARCH.4.2', 'ASST.2.1.1', 'ASST.2.3.1', 'ASST.3.10', 'ASST.3.11', 'ASST.4.1', 'ASST.4.3', 'ASST.5.3', 'ASST.7.6', 'BER.3.2', 'BER.4.2', 'BER.7.16.1', 'BER.7.7',
        'BES.1.5', 'DET.2.2', 'DET.5.3.1', 'GEB.3.3.3', 'GEB.4.2', 'GEB.7.1', 'NOT.2.1.1', 'REA.2.6.2.2', 'UMS.5.1'],
    );
    expect(labels('named').sort()).toEqual(['DET.3.8', 'DET.6.1.2', 'GEB.9.6', 'PERS.5.3']);
  });

  it('has one row per practice, with what belongs to it', () => {
    const rows = responsibilityRows(controlsOf(bsiCatalog), practiceTitles([bsiCatalog]));
    expect(rows.map((r) => r.key)).toEqual(['GC', 'ASST', 'PERS', 'BES', 'DLS', 'TEST', 'GEB', 'SENS', 'ARCH', 'BER', 'NOT', 'DET', 'REA', 'KONF', 'DEV']);
    const of = (key: string) => rows.find((r) => r.key === key)!;
    expect(of('GEB')).toMatchObject({ title: 'Gebäudemanagement', lead: { kind: 'lead' } });
    expect(of('GEB').within).toHaveLength(3);
    expect(of('GEB').named).toHaveLength(1);
    // A practice of the methodology has no parameter of its own for its tasks: whoever is responsible for the ISMS is.
    expect(of('GC').within.map((p) => getControlLabel(p.control))).toEqual(['UMS.5.1']);
    expect(of('GC').officer).toBeDefined();
  });

  it('gives a practice a row even if its tasks are not in the selection', () => {
    const only = controlsOf(bsiCatalog).filter((c) => getControlLabel(c) === 'GEB.7.1');
    expect(responsibilityRows(only, new Map())).toMatchObject([{ key: 'GEB', title: 'GEB', within: [{ kind: 'within' }] }]);
    expect(responsibilityRows(only, new Map())[0]).not.toHaveProperty('lead');
  });
});

describe('NIST SP 800-53', () => {
  it('asks for official, recipients and level of each policy control, except PM-1', () => {
    const rows = responsibilityRows(controlsOf(nistCatalog), practiceTitles([nistCatalog]));
    expect(rows.map((r) => r.key)).toEqual(['AC', 'AU']);
    const [ac] = rows;
    expect(ac).toMatchObject({ title: 'Access Control', lead: { paramIds: ['ac-01_odp.04'] }, within: [], named: [] });
    // One parameter in the statement stands for two in the assessment objectives.
    expect(ac!.recipients?.paramIds).toEqual(['ac-1_prm_1', 'ac-01_odp.01', 'ac-01_odp.02']);
    expect(ac!.level).toMatchObject({ paramIds: ['ac-01_odp.03'], choices: ['organization-level', 'mission/business process-level', 'system-level'] });
  });
});

it('finds nothing in a control without such parameters', () => {
  expect(peopleParamsOf({ id: 'x', title: 'X' })).toEqual([]);
  expect(peopleParamsOf({ id: 'x', title: 'X', params: [{ id: 'p', label: 'a person' }] })).toEqual([]);
});
