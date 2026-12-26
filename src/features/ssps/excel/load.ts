/**
 * What came back in an Excel file, as proposals (ADR-0109 §4–§7). Each field is compared with what it was when the file was saved and with what
 * TALOS has now: only what the person changed is taken, and if TALOS has another text by now, it is a conflict. A row says which place it is
 * about; whether that place exists, the workspace decides. Nothing is written before somebody accepts it. Decision IDs: ADR-0109, ADR-0092, ADR-0100.
 */
import { ArtifactRepository } from '@/data/artifactRepository';
import { loadWorkspaceIndex } from '@/data/workspaceIndex';
import { readXlsx, type ReadCell, type ReadSheet } from '@/data/xlsxRead';
import { addProposals, MAX_OPEN, useAutomation, type ImplementationProposal } from '@/features/automation/store';
import { UserError } from '@/models/appMessage';
import { IMPLEMENTATION_STATUS_VALUES } from '@/models/implementationStatus';
import type { SystemSecurityPlan } from '@/models/ssp';
import { logger } from '@/shared/logger';
import { COLUMN, fingerprint, FORMAT, HIDDEN_HEADS, VERSION, WORDS } from './format';
import { FIELDS, implementationRows, keyOfRow, normalize, rowKey, type ImplementationRow, type Values } from './rows';

export const PROBLEMS = ['new', 'unknown', 'twice', 'locked', 'formula', 'status', 'no-status'] as const;
export interface RowProblem {
  /** As Excel numbers it. */
  row: number;
  reason: (typeof PROBLEMS)[number];
  /** The control, as the file calls it. */
  control: string;
}
export interface LoadResult {
  changed: number;
  conflicts: number;
  /** Rows with an emptied cell: it keeps its text in TALOS. */
  emptied: number;
  /** Already waiting for a decision. */
  repeated: number;
  problems: RowProblem[];
}

type Row = ReadSheet['rows'][number];
const at = (row: Row, column: number): string => row.cells[column]?.text ?? '';

/** The sheet with the rows. @throws UserError */
function ourSheet(sheets: readonly ReadSheet[]): { rows: Row[]; codes: Map<string, string> } {
  const isHead = (cell: ReadCell | undefined) => cell?.text.startsWith(FORMAT) ?? false;
  const sheet = sheets.find((s) => s.rows[0]?.cells.some(isHead));
  if (!sheet) throw new UserError('excel-not-ours', {}, 'Not a file TALOS saved.');
  const [head, ...rows] = sheet.rows as [Row, ...Row[]];
  const version = Number(head.cells.find(isHead)!.text.slice(FORMAT.length));
  if (version > VERSION) throw new UserError('excel-newer', {}, 'The file has a newer format.');
  const words = sheets.find((s) => s.name === WORDS)?.rows ?? [];
  const known: readonly string[] = IMPLEMENTATION_STATUS_VALUES;
  const codes = new Map(words.filter((r) => known.includes(at(r, 1))).map((r) => [normalize(at(r, 0)).toLowerCase(), at(r, 1)]));
  if (HIDDEN_HEADS.some((h, i) => at(head, COLUMN.sspId + i) !== h) || codes.size === 0) throw new UserError('excel-columns', {}, 'Columns or sheets were moved or removed.');
  return { rows: rows.filter((r) => r.cells.some((c) => c && (c.formula || c.text.trim()))), codes };
}

const keyOf = (row: Row) => rowKey(at(row, COLUMN.sspId), at(row, COLUMN.requirementId), at(row, COLUMN.componentId));

/** What the row says now, and in which fields that is not what the file was saved with. */
function saidIn(row: Row, codes: ReadonlyMap<string, string>): { said: Values; touched: (keyof Values)[]; original: string[] } {
  const original = at(row, COLUMN.original).split(' ');
  const word = normalize(at(row, COLUMN.status));
  const said: Values = { status: codes.get(word.toLowerCase()) ?? word, description: normalize(at(row, COLUMN.description)), remarks: normalize(at(row, COLUMN.remarks)) };
  return { said, original, touched: FIELDS.filter((f, i) => fingerprint(said[f]) !== original[i]) };
}

interface Compared {
  before: Values;
  after: Values;
  conflict: boolean;
  emptied: boolean;
}
function compare(row: Row, now: ImplementationRow, codes: ReadonlyMap<string, string>): Compared | RowProblem['reason'] {
  const cells = [COLUMN.status, COLUMN.description, COLUMN.remarks];
  if (cells.some((c) => row.cells[c]?.formula)) return 'formula';
  const { said, touched, original } = saidIn(row, codes);
  if (now.locked && touched.length > 0) return 'locked';
  const changed = touched.filter((f) => said[f] !== '');
  if (changed.includes('status') && ![...codes.values()].includes(said.status)) return 'status';
  const after = { ...now.values };
  for (const f of changed) if (said[f] !== normalize(now.values[f])) after[f] = said[f];
  // OSCAL keeps the reason at the status.
  if (after.remarks && !after.status) return 'no-status';
  return {
    before: now.values,
    after,
    conflict: FIELDS.some((f, i) => after[f] !== now.values[f] && fingerprint(now.values[f]) !== original[i]),
    emptied: changed.length < touched.length,
  };
}

const implementationOf = ({ status, ...rest }: Values) => ({ ...(status ? { status } : {}), ...rest });
const same = (a: ImplementationProposal, b: ImplementationProposal) =>
  b.state === 'open' && a.document.uuid === b.document.uuid && a.requirementUuid === b.requirementUuid && a.component.uuid === b.component.uuid && JSON.stringify([a.before, a.after]) === JSON.stringify([b.before, b.after]);

/** `person`: who filled it in, as the user says. @throws UserError */
export async function proposeFromExcel(file: Uint8Array | ReadSheet[], { name, person }: { name: string; person: string }): Promise<LoadResult> {
  const start = performance.now();
  const { rows, codes } = ourSheet(Array.isArray(file) ? file : readXlsx(file));
  const ids = new Set(rows.map((r) => at(r, COLUMN.sspId)));
  const [index, all] = await Promise.all([loadWorkspaceIndex(), ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').getAll()]);
  if (!all.some((r) => ids.has(r.uuid))) throw new UserError('excel-other-workspace', {}, 'None of the systems of the file is in this workspace.');
  const places = new Map(all.filter((r) => ids.has(r.uuid)).flatMap((r) => implementationRows(r, index)).map((r) => [keyOfRow(r), r]));
  const times = new Map<string, number>();
  for (const row of rows) times.set(keyOf(row), (times.get(keyOf(row)) ?? 0) + 1);

  const already = useAutomation.getState().proposals.filter((p) => p.kind === 'implementation');
  const from = person.trim() ? { source: person.trim(), reason: name } : { source: name, reason: '' };
  const created = new Date().toISOString();
  const runs = new Map<string, string>();
  const proposals: ImplementationProposal[] = [];
  const result: LoadResult = { changed: 0, conflicts: 0, emptied: 0, repeated: 0, problems: [] };
  for (const row of rows) {
    const refuse = (reason: RowProblem['reason']) => result.problems.push({ row: row.number, reason, control: at(row, COLUMN.control).slice(0, 200) });
    const place = places.get(keyOf(row));
    if (!at(row, COLUMN.requirementId)) refuse('new');
    else if (!place) {
      // What nobody changed is no loss.
      if (saidIn(row, codes).touched.length > 0) refuse('unknown');
    } else if (times.get(keyOf(row))! > 1) refuse('twice');
    else {
      const compared = compare(row, place, codes);
      if (typeof compared === 'string') {
        refuse(compared);
        continue;
      }
      const { before, after, conflict, emptied } = compared;
      if (emptied) result.emptied++;
      if (FIELDS.every((f) => before[f] === after[f])) continue;
      const run = runs.get(place.ssp.uuid) ?? globalThis.crypto.randomUUID();
      runs.set(place.ssp.uuid, run);
      const proposal: ImplementationProposal = {
        kind: 'implementation', id: globalThis.crypto.randomUUID(), run, created, ...from, state: 'open', fromFile: true,
        document: place.ssp, control: place.control, requirementUuid: place.requirementUuid, component: place.component,
        before: implementationOf(before), after: implementationOf(after),
        ...(conflict ? { conflict } : {}),
      };
      if (already.some((p) => same(proposal, p))) result.repeated++;
      else {
        proposals.push(proposal);
        if (conflict) result.conflicts++;
        else result.changed++;
      }
    }
  }
  const open = useAutomation.getState().proposals.filter((p) => p.state === 'open').length;
  if (open + proposals.length > MAX_OPEN) throw new UserError('excel-too-many', { count: proposals.length, open, max: MAX_OPEN }, 'Too many open proposals.');
  if (proposals.length > 0) await addProposals(proposals);
  logger.info('Excel file read', ['ADR-0109'], { component: 'excel', event: 'excel_read', rows: rows.length, changed: result.changed, conflicts: result.conflicts, problems: result.problems.length, durationMs: Math.round(performance.now() - start) });
  return result;
}
