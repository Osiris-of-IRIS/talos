/**
 * Move an OSCAL document's dates by whole days (ADR-0063 §4): the shipped example is dated relative to
 * the day it is loaded, so its audits never look years old. Only fields that hold a date in OSCAL are
 * touched, never text or versions. Pure; the input is not changed. Decision IDs: ADR-0063.
 */
const DATE_FIELDS = new Set([
  'lastModified',
  'published',
  'dateAuthorized',
  'start',
  'end',
  'collected',
  'date', // of an action in the metadata
  'expires',
  'deadline',
]);
const DATE = /^(\d{4}-\d{2}-\d{2})(T.*)?$/;

function shiftDate(value: string, days: number): string {
  const m = DATE.exec(value);
  if (!m) return value;
  const d = new Date(`${m[1]}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10) + (m[2] ?? '');
}

export function shiftDocumentDates<T>(value: T, days: number): T {
  if (Array.isArray(value)) return value.map((v) => shiftDocumentDates(v, days)) as T;
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, v]) => [
      key,
      typeof v === 'string' && DATE_FIELDS.has(key) ? shiftDate(v, days) : shiftDocumentDates(v, days),
    ]),
  ) as T;
}

/** Whole days from `from` to `to` (`YYYY-MM-DD`). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}
