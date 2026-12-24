/**
 * Dates of an assessment: a real day, and not in the future. "Today" is the later of the local and the UTC day, so nobody
 * is refused the date of their own calendar. Decision IDs: ADR-0001, ADR-0060 §3. Covers TEST-DATE-01.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isFutureDay, isRealDay, latestToday } from '@/models/day';

afterEach(() => vi.restoreAllMocks());

describe('days', () => {
  it('knows real days, also in leap years', () => {
    expect(['2026-02-28', '2028-02-29', '2026-12-31'].every(isRealDay)).toBe(true);
    expect(['2030-02-31', '2026-02-29', '2026-13-01', '2026-00-10', '2026-1-1', '', '0000-00-00'].some(isRealDay)).toBe(false);
  });

  it('today is the later of the local and the UTC day', () => {
    const at = (offsetMinutes: number, now: string) => {
      vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-offsetMinutes);
      return latestToday(new Date(now));
    };
    expect(at(13 * 60, '2026-12-24T18:00:00Z')).toBe('2026-12-25'); // Auckland, already the 25th
    expect(at(-8 * 60, '2026-12-25T02:00:00Z')).toBe('2026-12-25'); // Los Angeles, still the 24th
  });

  it('tells a future day', () => {
    vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(0);
    const now = new Date('2026-12-24T18:00:00Z');
    expect(isFutureDay('2026-12-24', now)).toBe(false);
    expect(isFutureDay('2026-12-25', now)).toBe(true);
    expect(isFutureDay('', now)).toBe(false);
  });
});
