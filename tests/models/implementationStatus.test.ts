/**
 * How a status looks: a word, a symbol and a colour of its own for each, and the text as it is written for a status OSCAL
 * does not define. Covers TEST-SSPSTATE-01. Decision IDs: ADR-0078, ADR-0034, ADR-0044.
 */
import { describe, it, expect } from 'vitest';
import de from '@/locales/de.json';
import en from '@/locales/en.json';
import { CONTROL_STATUSES, controlStatus, isControlStatus } from '@/models/implementationStatus';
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
      byComponents: states.map((state, i) => ({ uuid: `b${i}`, componentUuid: 'c', description: '', ...(state ? { implementationStatus: { state } } : {}) })),
    });
    expect(controlStatus(control('implemented', 'planned', 'partial'))).toBe('planned');
    expect(controlStatus(control('not-applicable', 'implemented'))).toBe('implemented');
    expect(controlStatus(control('not-applicable'))).toBe('not-applicable');
    expect(controlStatus(control(undefined))).toBe('unspecified');
    expect(controlStatus(control())).toBe('unspecified');
  });
});
