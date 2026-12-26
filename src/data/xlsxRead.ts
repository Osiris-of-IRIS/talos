/**
 * Reads the texts of an `.xlsx` file that comes from outside and is not trusted (ADR-0109 §8): only the parts with sheets and texts are
 * unpacked, up to a limit; a document type is refused, as entities can blow up; formulas are marked and never worked out; macros and links are
 * not looked at. Decision IDs: ADR-0109.
 */
import { strFromU8, unzipSync } from 'fflate';
import { UserError } from '@/models/appMessage';

const LIMITS = { file: 10 * 1024 * 1024, unpacked: 100 * 1024 * 1024, rows: 50_000 };
/** What stands further to the right is not ours. */
const MAX_COLUMNS = 200;
const PARTS = /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/;

export interface ReadCell {
  text: string;
  formula?: true;
}
export interface ReadSheet {
  name: string;
  /** `number`: as the program shows it. Cells by column; one that is empty may be absent. */
  rows: { number: number; cells: (ReadCell | undefined)[] }[];
}

const invalid = (why: string) => new UserError('excel-file-invalid', {}, `Not a readable Excel file: ${why}.`);
const tooLarge = () => new UserError('excel-file-too-large', {}, 'The Excel file is too large.');

const all = (node: Document | Element, name: string): Element[] => [...node.getElementsByTagNameNS('*', name)];

function parse(files: Record<string, Uint8Array>, name: string): Document {
  const bytes = files[name];
  if (!bytes) throw invalid(`${name} is missing`);
  const text = strFromU8(bytes);
  if (/<!DOCTYPE/i.test(text)) throw invalid('it has a document type');
  const doc = new DOMParser().parseFromString(text, 'text/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) throw invalid(`${name} is broken`);
  return doc;
}

const unescape = (text: string) => text.replace(/_x([0-9a-f]{4})_/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
/** Of a plain or a rich text, without how it is spoken. */
const textOf = (node: Element) =>
  unescape(
    all(node, 't')
      .filter((t) => t.parentElement?.localName !== 'rPh')
      .map((t) => t.textContent ?? '')
      .join(''),
  );

/** "AB12" → 27. */
function columnOf(reference: string): number {
  let column = 0;
  for (const letter of /^[A-Z]{1,3}(?=\d)/.exec(reference)?.[0] ?? 'ZZZ') column = column * 26 + letter.charCodeAt(0) - 64;
  return column - 1;
}

function cellOf(cell: Element, shared: readonly string[]): ReadCell | undefined {
  if (all(cell, 'f').length > 0) return { text: '', formula: true };
  const type = cell.getAttribute('t');
  if (type === 'inlineStr') return { text: textOf(cell) };
  const value = all(cell, 'v')[0]?.textContent;
  if (value === undefined || value === null) return undefined;
  return { text: type === 's' ? (shared[Number(value)] ?? '') : type === 'str' ? unescape(value) : value };
}

/** @throws UserError */
export function readXlsx(bytes: Uint8Array, more: Partial<typeof LIMITS> = {}): ReadSheet[] {
  const limits = { ...LIMITS, ...more };
  if (bytes.length > limits.file) throw tooLarge();
  let size = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: ({ name, originalSize }) => {
        const wanted = PARTS.test(name);
        if (wanted) size += originalSize;
        if (size > limits.unpacked) throw tooLarge();
        return wanted;
      },
    });
  } catch (error) {
    throw error instanceof UserError ? error : invalid('it is no zip');
  }
  const shared = files['xl/sharedStrings.xml'] ? all(parse(files, 'xl/sharedStrings.xml'), 'si').map(textOf) : [];
  const targets = new Map(all(parse(files, 'xl/_rels/workbook.xml.rels'), 'Relationship').map((r) => [r.getAttribute('Id'), (r.getAttribute('Target') ?? '').replace(/^\/xl\//, '')]));
  let count = 0;
  return all(parse(files, 'xl/workbook.xml'), 'sheet').map((sheet) => {
    const id = [...sheet.attributes].find((a) => a.localName === 'id' && a.name !== 'id')?.value ?? '';
    const rows = all(parse(files, `xl/${targets.get(id)}`), 'row');
    count += rows.length;
    if (count > limits.rows) throw tooLarge();
    let previous = 0;
    return {
      name: sheet.getAttribute('name') ?? '',
      rows: rows.map((row) => {
        const number = Number(row.getAttribute('r')) || previous + 1;
        previous = number;
        const cells: (ReadCell | undefined)[] = [];
        for (const cell of all(row, 'c')) {
          const column = cell.hasAttribute('r') ? columnOf(cell.getAttribute('r')!) : cells.length;
          if (column < MAX_COLUMNS) cells[column] = cellOf(cell, shared);
        }
        return { number, cells: Array.from(cells) };
      }),
    };
  });
}
