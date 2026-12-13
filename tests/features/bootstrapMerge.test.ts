/**
 * Bootstrap "update existing" merge (ADR-0053 §3, PO decision Q7 2026-11-16 / Q3 2026-12-13):
 * merge a re-generated control-implementation into the stored one by control-id, keeping every
 * hand-entered requirement as it is. Pure, no IndexedDB.
 * Covers TEST-BOOTSTRAP-06.
 */
import { describe, it, expect } from 'vitest';
import {
  hasHandEnteredContent,
  mergeControlImplementation,
} from '@/features/bootstrap/mergeControlImplementation';
import type { SspControlImplementation, SspImplementedRequirement } from '@/models/ssp';

// adr_refs: ["ADR-0053", "ADR-0026"]

function ir(
  controlId: string,
  extra: Partial<SspImplementedRequirement> = {},
): SspImplementedRequirement {
  return { uuid: `uuid-${controlId}`, controlId, ...extra };
}

function planned(ids: string[], description = 'generated v2'): SspControlImplementation {
  return {
    description,
    implementedRequirements: ids.map((id) => ({ uuid: `new-${id}`, controlId: id })),
  };
}

const WITH_STATUS = ir('A.1', {
  byComponents: [
    {
      componentUuid: 'comp-1',
      uuid: 'bc-1',
      description: 'Done by the firewall team.',
      implementationStatus: { state: 'implemented', remarks: 'Checked in Q3.' },
    },
  ],
});

describe('hasHandEnteredContent', () => {
  it('is false for a requirement exactly as the generator writes it (uuid + control-id only)', () => {
    expect(hasHandEnteredContent(ir('A.1'))).toBe(false);
  });

  it('treats empty arrays and blank remarks as untouched', () => {
    expect(
      hasHandEnteredContent(
        ir('A.1', { byComponents: [], statements: [], props: [], remarks: '  ' }),
      ),
    ).toBe(false);
  });

  it.each<[string, Partial<SspImplementedRequirement>]>([
    ['remarks', { remarks: 'Hand-written note' }],
    ['by-components (status)', { byComponents: WITH_STATUS.byComponents }],
    ['set-parameters', { setParameters: [{ paramId: 'p1', values: ['90 days'] }] }],
    ['statements', { statements: [{ statementId: 'A.1_smt', uuid: 's1' }] }],
    ['responsible-roles', { responsibleRoles: [{ roleId: 'admin' }] }],
    ['links', { links: [{ href: 'https://example.org' }] }],
    ['props', { props: [{ name: 'x', value: 'y' }] }],
  ])('is true when the requirement has %s', (_label, extra) => {
    expect(hasHandEnteredContent(ir('A.1', extra))).toBe(true);
  });
});

describe('mergeControlImplementation', () => {
  it('keeps an existing requirement (uuid, status, remarks) for a control that is still in the baseline', () => {
    const existing: SspControlImplementation = {
      description: 'v1',
      implementedRequirements: [WITH_STATUS],
    };
    const { controlImplementation } = mergeControlImplementation(existing, planned(['A.1']));
    expect(controlImplementation.implementedRequirements).toEqual([WITH_STATUS]);
  });

  it('adds new baseline controls in baseline order, reusing existing requirements in place', () => {
    const existing: SspControlImplementation = {
      description: 'v1',
      implementedRequirements: [ir('A.2', { remarks: 'kept' })],
    };
    const { controlImplementation } = mergeControlImplementation(
      existing,
      planned(['A.1', 'A.2', 'A.3']),
    );
    expect(controlImplementation.implementedRequirements.map((r) => r.uuid)).toEqual([
      'new-A.1',
      'uuid-A.2',
      'new-A.3',
    ]);
    expect(controlImplementation.implementedRequirements[1]!.remarks).toBe('kept');
  });

  it('removes untouched controls that left the baseline', () => {
    const existing: SspControlImplementation = {
      description: 'v1',
      implementedRequirements: [ir('A.1'), ir('OLD.1')],
    };
    const result = mergeControlImplementation(existing, planned(['A.1']));
    expect(result.controlImplementation.implementedRequirements.map((r) => r.controlId)).toEqual([
      'A.1',
    ]);
    expect(result.removedControlIds).toEqual(['OLD.1']);
    expect(result.keptControlIds).toEqual([]);
  });

  it('keeps hand-edited controls that left the baseline, after the baseline controls, and reports them', () => {
    const old = ir('OLD.1', { remarks: 'We still do this.' });
    const existing: SspControlImplementation = {
      description: 'v1',
      implementedRequirements: [old, ir('A.1')],
    };
    const result = mergeControlImplementation(existing, planned(['A.1']));
    expect(result.controlImplementation.implementedRequirements.map((r) => r.controlId)).toEqual([
      'A.1',
      'OLD.1',
    ]);
    expect(result.controlImplementation.implementedRequirements[1]).toBe(old);
    expect(result.keptControlIds).toEqual(['OLD.1']);
    expect(result.removedControlIds).toEqual([]);
  });

  it('keeps a hand-edited description and control-implementation set-parameters', () => {
    const existing: SspControlImplementation = {
      description: 'Our own words',
      setParameters: [{ paramId: 'p', values: ['1'] }],
      implementedRequirements: [],
    };
    const { controlImplementation } = mergeControlImplementation(existing, planned(['A.1']));
    expect(controlImplementation.description).toBe('Our own words');
    expect(controlImplementation.setParameters).toEqual([{ paramId: 'p', values: ['1'] }]);
  });

  it('takes the generated description when the stored one is blank', () => {
    const existing: SspControlImplementation = { description: ' ', implementedRequirements: [] };
    expect(
      mergeControlImplementation(existing, planned([], 'gen')).controlImplementation.description,
    ).toBe('gen');
  });

  it('treats a missing stored control-implementation as empty (everything new)', () => {
    const result = mergeControlImplementation(undefined, planned(['A.1']));
    expect(result.controlImplementation).toEqual(planned(['A.1']));
  });

  it('matches only the first stored requirement per control-id; further duplicates follow the orphan rule', () => {
    const dupTouched = { ...ir('A.1', { remarks: 'second copy' }), uuid: 'dup-2' };
    const dupBlank = { ...ir('A.1'), uuid: 'dup-3' };
    const existing: SspControlImplementation = {
      description: 'v1',
      implementedRequirements: [ir('A.1'), dupTouched, dupBlank],
    };
    const result = mergeControlImplementation(existing, planned(['A.1']));
    expect(result.controlImplementation.implementedRequirements.map((r) => r.uuid)).toEqual([
      'uuid-A.1',
      'dup-2',
    ]);
  });

  it('does not mutate its inputs', () => {
    const existing: SspControlImplementation = {
      description: 'v1',
      implementedRequirements: [ir('OLD.1')],
    };
    const plan = planned(['A.1']);
    const before = structuredClone({ existing, plan });
    mergeControlImplementation(existing, plan);
    expect({ existing, plan }).toEqual(before);
  });
});
