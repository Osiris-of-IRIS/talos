/**
 * Assessment objectives and methods of a control (ADR-0057, PO 2026-12-20): OSCAL parts
 * `assessment-objective` / `assessment-method` (method prop in the RMF namespace, BSI datamodel 2.7);
 * generated ones are marked with a TALOS prop and rank last; the method of a generated objective comes
 * from the type of the control's BSI action word (policy → EXAMINE, process-procedure → EXAMINE +
 * INTERVIEW, software → TEST, hardware → TEST + EXAMINE), else EXAMINE. Bootstrap profiles carry the
 * generated ones as alters; a re-run replaces only the marked parts and keeps the user's own.
 * Covers TEST-AP-01.
 */
import { describe, it, expect } from 'vitest';
import {
  RMF_NS,
  authoredAssessmentParts,
  controlActionWord,
  generatedAssessmentParts,
  methodsForActionWord,
  methodsOf,
  objectiveProse,
  withGeneratedAssessmentAlters,
} from '@/models/assessmentObjectives';
import { TALOS_NS } from '@/models/talosProps';
import type { Control, Part } from '@/models/control';
import type { Modify } from '@/models/profile';

const BSI_AW =
  'https://github.com/BSI-Bund/Stand-der-Technik-Bibliothek/tree/main/documentation/namespaces/action_words.csv';

function control(id: string, actionWord?: string, extraParts: Part[] = []): Control {
  return {
    id,
    title: `Control ${id}`,
    params: [{ id: `${id}-prm1`, label: 'regelmäßig', values: ['jährlich'] }],
    parts: [
      {
        id: `${id}_stm`,
        name: 'statement',
        prose: `X MUSS die Regeln {{ insert: param, ${id}-prm1 }} überprüfen.`,
        ...(actionWord ? { props: [{ name: 'action_word', ns: BSI_AW, value: actionWord }] } : {}),
      },
      ...extraParts,
    ],
  };
}

const authoredObjective: Part = {
  id: 'C1_obj',
  name: 'assessment-objective',
  prose: 'Determine whether the rules are reviewed.',
};
const authoredMethod: Part = {
  id: 'C1_asm',
  name: 'assessment-method',
  props: [{ name: 'method', ns: RMF_NS, value: 'INTERVIEW' }],
  prose: 'Ask the ISMS officer.',
};

describe('assessment objectives and methods (TEST-AP-01)', () => {
  it('maps BSI action-word types to methods, EXAMINE for anything unknown', () => {
    expect(methodsForActionWord('überprüfen')).toEqual(['EXAMINE']); // policy
    expect(methodsForActionWord('analysieren')).toEqual(['EXAMINE', 'INTERVIEW']); // process-procedure
    expect(methodsForActionWord('aktivieren')).toEqual(['TEST']); // software
    expect(methodsForActionWord(undefined)).toEqual(['EXAMINE']);
    expect(methodsForActionWord('erfinden')).toEqual(['EXAMINE']);
  });

  it('reads the action word from the statement part', () => {
    expect(controlActionWord(control('C1', 'aktivieren'))).toBe('aktivieren');
    expect(controlActionWord(control('C1'))).toBeUndefined();
  });

  it('generates an objective from the statement (params resolved) and marked method parts', () => {
    const parts = generatedAssessmentParts(control('C1', 'aktivieren'));
    expect(parts.map((p) => p.name)).toEqual(['assessment-objective', 'assessment-method']);
    expect(parts[0]!.id).toBe('C1_obj');
    expect(objectiveProse(parts)).toBe('X MUSS die Regeln jährlich überprüfen.');
    expect(methodsOf(parts)).toEqual(['TEST']);
    for (const p of parts)
      expect(p.props).toContainEqual({ name: 'generated-by', ns: TALOS_NS, value: 'action-word' });
    expect(generatedAssessmentParts(control('C2'))[0]!.props).toContainEqual({
      name: 'generated-by',
      ns: TALOS_NS,
      value: 'default',
    });
  });

  it('tells authored parts from generated ones; the legacy name "objective" counts as authored', () => {
    const generated = generatedAssessmentParts(control('C1', 'aktivieren'));
    const c = control('C1', 'aktivieren', [authoredObjective, authoredMethod, ...generated]);
    expect(authoredAssessmentParts(c).map((p) => p.id)).toEqual(['C1_obj', 'C1_asm']);
    expect(methodsOf(authoredAssessmentParts(c))).toEqual(['INTERVIEW']);
    const legacy = control('C3', undefined, [{ id: 'C3_obj', name: 'objective', prose: 'old' }]);
    expect(authoredAssessmentParts(legacy)).toHaveLength(1);
  });

  it('bootstrap alters: adds marked parts for controls without authored ones, keeps the user’s alters, replaces earlier generated ones', () => {
    const userAlter = {
      controlId: 'C2',
      adds: [{ position: 'ending' as const, parts: [{ name: 'guidance', prose: 'mine' }] }],
    };
    const modify: Modify = { alters: [userAlter] };
    const controls = [
      control('C1', 'aktivieren', [authoredObjective]),
      control('C2', 'überprüfen'),
    ];
    const first = withGeneratedAssessmentAlters(modify, controls);
    // C1 has an authored objective: nothing generated. C2 gets the generated parts next to the user's own add.
    expect(first.alters!.map((a) => a.controlId)).toEqual(['C2']);
    const c2Parts = first.alters![0]!.adds!.flatMap((a) => a.parts ?? []);
    expect(c2Parts.map((p) => p.name)).toEqual([
      'guidance',
      'assessment-objective',
      'assessment-method',
    ]);
    // Re-run after C2 gained its own objective upstream: generated parts go, the user's add stays.
    const second = withGeneratedAssessmentAlters(first, [
      control('C2', 'überprüfen', [{ id: 'C2_obj', name: 'assessment-objective', prose: 'BSI' }]),
    ]);
    expect(
      second
        .alters!.flatMap((a) => a.adds ?? [])
        .flatMap((a) => a.parts ?? [])
        .map((p) => p.name),
    ).toEqual(['guidance']);
    // Idempotent: the same controls twice give the same modify.
    expect(withGeneratedAssessmentAlters(first, controls)).toEqual(first);
    // The input is not mutated.
    expect(modify.alters).toEqual([userAlter]);
  });
});
