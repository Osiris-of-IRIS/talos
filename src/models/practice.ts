/**
 * BSI's practices (Praktiken): the top-level groups of Grundschutz++, and what each is about. From the namespace file
 * `practices.csv`, column "Schwerpunkt". Pure. Decision IDs: ADR-0080.
 */
import { parseCsv } from '@/data/csvParse';

const FOCUS = {
  Methodik: 'methodology',
  Risiko: 'risk',
  Organisatorisch: 'organizational',
  Technisch: 'technical',
} as const;
export type PracticeFocus = (typeof FOCUS)[keyof typeof FOCUS];

/** Practice uuid (lower case) → focus. A focus TALOS does not know ("Sonstige") is left out. @throws without the columns. */
export function parsePractices(csv: string): Record<string, PracticeFocus> {
  const rows = parseCsv(csv);
  if (rows.some((r) => r.UUID === undefined || r.Schwerpunkt === undefined)) throw new Error('practices.csv has no column "UUID" or "Schwerpunkt".');
  return Object.fromEntries(
    rows.flatMap((r) => {
      const uuid = r.UUID!.trim().toLowerCase();
      const focus = new Map<string, PracticeFocus>(Object.entries(FOCUS)).get(r.Schwerpunkt!.trim());
      return uuid && focus ? [[uuid, focus]] : [];
    }),
  );
}
