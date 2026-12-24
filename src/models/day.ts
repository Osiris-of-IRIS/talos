// Days as `YYYY-MM-DD`: is it a real one, does it lie in the future. Pure. Decision IDs: ADR-0060 §3.

/** False for 2030-02-31, which a date-time would silently turn into a March day or refuse. */
export function isRealDay(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(day);
}

/** The later of the local and the UTC day: TALOS writes UTC days, people type those of their own calendar. */
export function latestToday(now = new Date()): string {
  const utc = now.toISOString().slice(0, 10);
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  return local > utc ? local : utc;
}

export const isFutureDay = (day: string, now = new Date()): boolean => day > latestToday(now);
