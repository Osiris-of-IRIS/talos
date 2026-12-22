/**
 * Editing assessment information (ADR-0068 §1): objective, methods, how to check (the method's prose)
 * and what to check (`assessment-objects`, BSI datamodel §2.7) — the same functions for a plan and a
 * profile. An edit changes only what it names; what TALOS does not show survives. A profile's own
 * parts (§2) win over an imported profile's and the catalog's, get ids of their own, replace the
 * generated ones and survive a bootstrap re-run.
 * Decision IDs: ADR-0001, ADR-0068, ADR-0057. Covers TEST-AP-06.
 */
import { describe, expect, it } from 'vitest';
import {
  methodEntries,
  ownAssessmentParts,
  withMethod,
  withMethodText,
  withObjectiveText,
  withOwnAssessmentParts,
  withoutOwnAssessmentParts,
} from '@/models/assessmentParts';
import { RMF_NS, generatedAssessmentParts, methodPart, methodsOf, objectiveProse, withGeneratedAssessmentAlters } from '@/models/assessmentObjectives';
import { effectiveAssessmentParts } from '@/data/assessmentPlanGeneration';
import { applyProfileModify } from '@/models/profileModify';
import type { Control, Part } from '@/models/control';
import type { Profile } from '@/models/profile';

const objective = (id: string, prose: string, parts?: Part[]): Part => ({ id, name: 'assessment-objective', prose, ...(parts ? { parts } : {}) });
const examine: Part = {
  ...methodPart('C1_asm-examine', 'EXAMINE'),
  prose: 'Compare the policy with the template.',
  parts: [
    { id: 'C1_asm-examine_obj', name: 'assessment-objects', prose: 'The policy', props: [{ name: 'assessment-object', value: 'DOC' }] },
    { id: 'x', name: 'note', prose: 'keep me' },
  ],
};
const control = (...parts: Part[]): Control => ({
  id: 'C1',
  title: 'Control',
  parts: [{ id: 'C1_smt', name: 'statement', prose: 'Do it.' }, ...parts],
});

describe('editing parts', () => {
  const parts = [objective('C1_obj', 'Main', [objective('C1_obj-1', 'Detail')]), examine];

  it('reads the methods with instruction and objects', () => {
    expect(methodEntries(parts)).toEqual([
      { index: 1, method: 'EXAMINE', instruction: 'Compare the policy with the template.', objects: 'The policy' },
    ]);
  });

  it('changing a method keeps the objective with its sub-objectives; changing the objective keeps the instructions', () => {
    const more = withMethod(parts, 'TEST', true, 'C1');
    expect(more[0]).toEqual(parts[0]);
    expect(methodsOf(more)).toEqual(['EXAMINE', 'TEST']);
    const text = withObjectiveText(parts, 'New', 'C1');
    expect(objectiveProse(text)).toBe('New');
    expect(text[0]!.id).toBe('C1_obj');
    expect(text.find((p) => p.name === 'assessment-method')).toEqual(examine);
  });

  it('switching a method off removes it, on again adds an empty one with an id of its own', () => {
    const off = withMethod(parts, 'EXAMINE', false, 'C1');
    expect(methodsOf(off)).toEqual([]);
    const on = withMethod([objective('C1_asm-examine', 'odd id')], 'EXAMINE', true, 'C1');
    expect(on[1]!.id).toBe('C1_asm-examine-2');
    expect(on[1]!.props).toEqual([{ name: 'method', ns: RMF_NS, value: 'EXAMINE' }]);
    expect(withMethod(parts, 'EXAMINE', true, 'C1')).toEqual(parts);
  });

  it('instruction and objects change alone; other content of the method stays; empty text goes', () => {
    const next = withMethodText(parts, 1, { objects: 'The approval', instruction: 'Read it.' })[1]!;
    expect(next.prose).toBe('Read it.');
    expect(next.parts).toEqual([{ ...examine.parts![0], prose: 'The approval' }, examine.parts![1]]);
    const cleared = withMethodText(parts, 1, { objects: '', instruction: '' })[1]!;
    expect(cleared.prose).toBeUndefined();
    expect(cleared.parts).toEqual([examine.parts![1]]);
    const added = withMethodText([methodPart('m', 'TEST')], 0, { objects: 'The server' })[0]!;
    expect(added.parts).toEqual([{ id: 'm_objects', name: 'assessment-objects', prose: 'The server' }]);
  });

  it('an edited generated part is no longer marked as generated; the input is not changed', () => {
    const generated = generatedAssessmentParts(control());
    const before = structuredClone(generated);
    const next = withObjectiveText(generated, 'Mine', 'C1');
    expect(JSON.stringify(next)).not.toContain('generated-by');
    expect(generated).toEqual(before);
  });
});

describe('precedence, objective and methods each from the first source that has one', () => {
  it('a source with only instructions keeps them, next to the generated objective', () => {
    const c = control(examine);
    const e = effectiveAssessmentParts(c, c);
    expect(e.source).toBe('catalog');
    expect(methodEntries(e.parts)[0]!.instruction).toBe('Compare the policy with the template.');
    expect(objectiveProse(e.parts)).toBe('Do it.');
  });

  it("a profile's objective without a method takes the catalog's methods before a generated one", () => {
    const catalog = control(examine);
    const tailored = control(examine, objective('own', 'Mine'));
    const e = effectiveAssessmentParts(tailored, catalog);
    expect(e.source).toBe('profile');
    expect(methodsOf(e.parts)).toEqual(['EXAMINE']);
    expect(objectiveProse(e.parts)).toBe('Mine');
  });
});

describe('own parts of a profile', () => {
  const profile = (modify?: Profile['modify']): Profile => ({
    uuid: 'p',
    metadata: { title: 'P', version: '1', oscalVersion: '1.2.3' },
    imports: [],
    ...(modify ? { modify } : {}),
  });
  const tailor = (p: Profile, c: Control) => applyProfileModify(new Map([['c1', c]]), p.modify).controlsById.get('c1')!;
  const effective = (p: Profile, imported: Control, catalog: Control) => effectiveAssessmentParts(tailor(p, imported), catalog);
  const ids = (c: Control) => {
    const out: string[] = [];
    const walk = (list?: Part[]) => list?.forEach((x) => (x.id && out.push(x.id), walk(x.parts)));
    walk(c.parts);
    return out;
  };

  it("win over the catalog's, which stay visible, with no id used twice", () => {
    const catalog = control(objective('C1_obj', 'Catalog', [objective('C1_obj-1', 'Sub')]), examine);
    const own = withObjectiveText(effective(profile(), catalog, catalog).parts, 'Mine', 'C1');
    const p = withOwnAssessmentParts(profile(), catalog, catalog, own);
    const e = effective(p, catalog, catalog);
    expect([e.source, objectiveProse(e.parts)]).toEqual(['profile', 'Mine']);
    expect(methodEntries(e.parts)[0]!.objects).toBe('The policy');
    expect(JSON.stringify(tailor(p, catalog))).toContain('"Catalog"');
    const all = ids(tailor(p, catalog));
    expect(new Set(all).size).toBe(all.length);
    // editing again replaces, never piles up
    const again = withOwnAssessmentParts(p, catalog, catalog, withObjectiveText(ownAssessmentParts(p, 'C1'), 'Mine 2', 'C1'));
    expect(objectiveProse(effective(again, catalog, catalog).parts)).toBe('Mine 2');
    expect(again.modify!.alters![0]!.adds).toHaveLength(1);
  });

  it("win over an imported profile's", () => {
    const catalog = control();
    const imported = control(objective('C1_obj', 'Imported profile'), examine);
    const own = withObjectiveText(effective(profile(), imported, catalog).parts, 'Mine', 'C1');
    const p = withOwnAssessmentParts(profile(), imported, catalog, own);
    expect(objectiveProse(effective(p, imported, catalog).parts)).toBe('Mine');
    expect(effective(withoutOwnAssessmentParts(p, imported, catalog), imported, catalog).source).toBe('profile');
    expect(objectiveProse(effective(withoutOwnAssessmentParts(p, imported, catalog), imported, catalog).parts)).toBe('Imported profile');
    expect(withoutOwnAssessmentParts(p, imported, catalog).modify).toBeUndefined();
  });

  it('replace the generated ones; other alters of the control stay', () => {
    const catalog = control();
    const other = { position: 'ending' as const, parts: [{ name: 'guidance', prose: 'mine' }] };
    const p0 = profile(withGeneratedAssessmentAlters({ alters: [{ controlId: 'C1', removes: [{ byName: 'x' }], adds: [other] }] }, [catalog]));
    expect(ownAssessmentParts(p0, 'C1')).toEqual([]); // generated parts are not the user's
    const p = withOwnAssessmentParts(p0, catalog, catalog, [objective('C1_obj', 'Mine')]);
    expect(p.modify!.alters).toEqual([
      { controlId: 'C1', removes: [{ byName: 'x' }], adds: [other, { position: 'ending', parts: [objective('C1_obj', 'Mine')] }] },
    ]);
    expect(withoutOwnAssessmentParts(p, catalog, catalog).modify!.alters).toEqual([{ controlId: 'C1', removes: [{ byName: 'x' }], adds: [other] }]);
  });

  it('a bootstrap re-run adds nothing generated next to them', () => {
    const catalog = control();
    const p = withOwnAssessmentParts(profile(), catalog, catalog, [objective('C1_obj', 'Mine')]);
    expect(withGeneratedAssessmentAlters(p.modify, [catalog])).toEqual(p.modify);
  });
});
