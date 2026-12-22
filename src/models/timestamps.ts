/** Now (or `date`) as TALOS writes it into documents: UTC, whole seconds (ADR-0062, as BSI requires). */
export function nowTimestamp(date: Date = new Date()): string {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}
