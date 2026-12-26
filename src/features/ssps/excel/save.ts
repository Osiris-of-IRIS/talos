/**
 * The implementation of SSPs as an Excel file for somebody without TALOS (ADR-0109 §2–§3). Status, description and reason can be changed, the rest
 * is locked. Loaded on demand. Decision IDs: ADR-0109, ADR-0100.
 */
import { ArtifactRepository } from '@/data/artifactRepository';
import { loadWorkspaceIndex } from '@/data/workspaceIndex';
import { MAX_CELL, writeXlsx, type Cell, type Sheet } from '@/data/xlsxWrite';
import { IMPLEMENTATION_STATUS_VALUES } from '@/models/implementationStatus';
import type { SystemSecurityPlan } from '@/models/ssp';
import { logger } from '@/shared/logger';
import { COLUMN, FORMAT, HIDDEN_HEADS, fingerprint, VERSION, WORDS } from './format';
import { FIELDS, implementationRows, type ImplementationRow } from './rows';

type Translate = (key: string, params?: Record<string, string | number>) => string;
export interface Wanted {
  uuid: string;
  /** Uuids of its requirements; absent: all. */
  only?: ReadonlySet<string>;
}

const cut = (text: string) => (text.length > MAX_CELL ? `${text.slice(0, MAX_CELL - 1)}…` : text);

function rowOf({ ssp, requirementUuid, control, requires, component, values, locked }: ImplementationRow, statusWord: (status: string) => string, t: Translate): Cell[] {
  const shown = locked === 'statements' ? { status: '', description: '', remarks: '' } : values;
  const editable = !locked;
  return [
    { text: ssp.title },
    { text: control.label },
    { text: cut(requires) },
    { text: component.title },
    { text: statusWord(shown.status), editable },
    { text: cut(shown.description), editable },
    { text: cut(shown.remarks), editable },
    { text: locked ? t(`excel_locked_${locked}`) : '' },
    { text: ssp.uuid },
    { text: requirementUuid },
    { text: component.uuid },
    { text: FIELDS.map((f) => fingerprint(cut(shown[f]))).join(' ') },
  ];
}

/** `rows`: how many there are below the head. */
export async function sheetsOf(wanted: readonly Wanted[], t: Translate): Promise<{ sheets: Sheet[]; rows: number }> {
  const [index, all] = await Promise.all([loadWorkspaceIndex(), ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').getAll()]);
  const records = new Map(all.map((r) => [r.uuid, r]));
  const words = IMPLEMENTATION_STATUS_VALUES.map((code) => ({ code: code as string, word: t(`implementation_status_${code}`) }));
  const statusWord = (status: string) => words.find((w) => w.code === status)?.word ?? status;
  const rows = wanted.flatMap(({ uuid, only }) => {
    const record = records.get(uuid);
    return record ? implementationRows(record, index, only).map((row) => rowOf(row, statusWord, t)) : [];
  });
  const heads = ['system', 'control', 'requires', 'component', 'status', 'description', 'remarks', 'note'].map((c) => t(`excel_col_${c}`));
  const widths = [22, 30, 60, 22, 22, 60, 40, 30];
  return {
    rows: rows.length,
    sheets: [
      {
        name: t('excel_sheet_implementation'),
        locked: true,
        frozenRows: 1,
        columns: [...widths.map((width) => ({ width })), ...HIDDEN_HEADS.map(() => ({ width: 12, hidden: true }))],
        rows: [[...heads, ...HIDDEN_HEADS].map((text) => ({ text, head: true })), ...rows],
        choices: { column: COLUMN.status, sheet: WORDS, rows: words.length },
      },
      { name: t('excel_sheet_guide'), locked: true, columns: [{ width: 100 }], rows: ['guide_1', 'guide_2', 'guide_3', 'guide_4'].map((key) => [{ text: t(`excel_${key}`) }]) },
      { name: WORDS, hidden: true, locked: true, columns: [{ width: 30 }, { width: 20 }], rows: words.map(({ code, word }) => [{ text: word }, { text: code }]) },
    ],
  };
}

export async function excelFile(wanted: readonly Wanted[], t: Translate): Promise<{ blob: Blob; rows: number }> {
  const start = performance.now();
  const { sheets, rows } = await sheetsOf(wanted, t);
  const bytes = writeXlsx(sheets);
  logger.info('Implementation saved as Excel', ['ADR-0109'], { component: 'excel', event: 'excel_saved', format: `${FORMAT}${VERSION}`, ssps: wanted.length, rows, bytes: bytes.length, durationMs: Math.round(performance.now() - start) });
  return { blob: new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), rows };
}
