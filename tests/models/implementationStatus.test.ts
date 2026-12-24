/**
 * How a status looks: a word, a symbol and a colour of its own for each, and the text as it is written for a status OSCAL
 * does not define. And the status of a control described statement by statement.
 * Covers TEST-SSPSTATE-01. Decision IDs: ADR-0078, ADR-0034, ADR-0044, ADR-0098.
 */
import { describe, it, expect } from 'vitest';
import { de, en } from '../resolvedTexts';
import type { Control, Part } from '@/models/control';
import { CONTROL_STATUSES, controlStatus, isControlStatus, isMet } from '@/models/implementationStatus';
import { STATUS_LOOK } from '@/shared/statusLook';

describe('look of the implementation status (TEST-SSPSTATE-01)', () => {
  it('every status has its own symbol and colour, and a word in both languages', () => {
    const looks = CONTROL_STATUSES.map((s) => STATUS_LOOK[s]);
    expect(new Set(looks.map((l) => l.symbol)).size).toBe(6);
    expect(new Set(looks.map((l) => l.color)).size).toBe(6);
    for (const { labelKey, color } of looks) {
      expect(de).toHaveProperty([labelKey]);
      expect(en).toHaveProperty([labelKey]);
      expect(color).toMatch(/^var\(--color-/);
    }
  });

  it('knows its own statuses only', () => {
    expect(isControlStatus('partial')).toBe(true);
    expect(isControlStatus('bogus')).toBe(false);
    expect(isControlStatus('toString')).toBe(false);
  });

  it('a control has its least complete status; "not applicable" counts only if nothing else is said', () => {
    const control = (...states: (string | undefined)[]) => ({
      uuid: 'r',
      controlId: 'C',
      byComponents: states.map((state, i) => ({ uuid: `b${i}`, componentUuid: 'c', description: 'x', ...(state ? { implementationStatus: { state } } : {}) })),
    });
    expect(controlStatus(control('implemented', 'planned', 'partial'))).toBe('planned');
    expect(controlStatus(control('not-applicable', 'implemented'))).toBe('implemented');
    expect(controlStatus(control('not-applicable'))).toBe('not-applicable');
    expect(controlStatus(control(undefined))).toBe('unspecified');
    expect(controlStatus(control())).toBe('unspecified');
  });
});

// ADR-0098 §3 and §4.
describe('"not applicable" and descriptions per statement', () => {
  const by = (state: string, text = 'x', remarks?: string) => ({ uuid: state + text, componentUuid: 'c', description: text, implementationStatus: { state, ...(remarks ? { remarks } : {}) } });
  const requirement = (byComponents: ReturnType<typeof by>[], statements: Record<string, ReturnType<typeof by>[]> = {}) => ({
    uuid: 'r',
    controlId: 'C',
    byComponents,
    statements: Object.entries(statements).map(([statementId, own]) => ({ uuid: statementId, statementId, byComponents: own })),
  });
  const item = (id: string, parts?: Part[]): Part => ({ id, name: 'item', prose: id, ...(parts ? { parts } : {}) });
  const control: Control = { id: 'C', title: 'C', parts: [{ id: 'smt', name: 'statement', parts: [item('a', [item('a.1'), item('a.2')]), item('b')] }, { id: 'gdn', name: 'guidance', parts: [item('g')] }] };

  it('"not applicable" needs a reason, in the remarks or the description', () => {
    expect(controlStatus(requirement([by('not-applicable', '')]))).toBe('unspecified');
    expect(controlStatus(requirement([by('not-applicable', ' ', ' ')]))).toBe('unspecified');
    expect(controlStatus(requirement([by('not-applicable', '', 'No such device.')]))).toBe('not-applicable');
    expect(controlStatus(requirement([by('not-applicable', 'No such device.')]))).toBe('not-applicable');
    expect(controlStatus(requirement([by('not-applicable', ''), by('implemented')]))).toBe('implemented');
    expect(controlStatus(requirement([by('not-applicable', 'No such device.'), by('not-applicable', '')]))).toBe('unspecified');
  });

  it('a control described statement by statement has a status', () => {
    expect(controlStatus(requirement([], { a: [by('implemented')], b: [by('implemented')] }), control)).toBe('implemented');
    expect(controlStatus(requirement([], { 'a.1': [by('implemented')], 'a.2': [by('planned')], b: [by('implemented')] }), control)).toBe('planned');
  });

  it('it is only partial while a statement is missing, except when the whole is described too', () => {
    expect(controlStatus(requirement([], { a: [by('implemented')] }), control)).toBe('partial');
    expect(controlStatus(requirement([], { 'a.1': [by('implemented')], b: [by('implemented')] }), control)).toBe('partial');
    expect(controlStatus(requirement([], { a: [by('planned')] }), control)).toBe('planned');
    expect(controlStatus(requirement([], { smt: [by('implemented')] }), control)).toBe('implemented');
    expect(controlStatus(requirement([by('implemented')], { a: [by('implemented')] }), control)).toBe('implemented');
  });

  it('"alternative" meets a control, but not beside something partial', () => {
    expect(isMet(requirement([by('alternative'), by('implemented')]))).toBe(true);
    expect(isMet(requirement([by('alternative'), by('partial')]))).toBe(false);
    expect(isMet(requirement([by('partial')]))).toBe(false);
  });
});
