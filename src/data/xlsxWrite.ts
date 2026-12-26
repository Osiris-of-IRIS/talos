/**
 * Writes a small `.xlsx` file: text in cells, locked or editable, hidden columns and sheets, a list of words to choose from. No formulas:
 * every cell is text, also one that starts with "=". Pure; linear in cells. Decision IDs: ADR-0109.
 */
import { strToU8, zipSync } from 'fflate';

/** Excel cuts off what is longer. */
export const MAX_CELL = 32_767;

export interface Cell {
  text: string;
  /** Can be changed in a locked sheet; it is coloured. */
  editable?: boolean;
  head?: boolean;
}
export interface Sheet {
  /** At most 31 characters, none of `[]:*?/\`. */
  name: string;
  /** Widths in characters. */
  columns: { width: number; hidden?: boolean }[];
  rows: Cell[][];
  hidden?: boolean;
  locked?: boolean;
  /** Rows that stay at the top. */
  frozenRows?: number;
  /** The cells of this column below the first row offer the first column of another sheet. */
  choices?: { column: number; sheet: string; rows: number };
}

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
const TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml';

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escapeXml = (text: string) => text.replace(/[&<>"]/g, (c) => ENTITIES[c]!);
/** XML has no place for most control characters, and Excel reads `_x0041_` as "A". */
// eslint-disable-next-line no-control-regex -- the point of it
const cellText = (text: string) => escapeXml(text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/_(?=x[0-9a-f]{4}_)/gi, '_x005F_'));

/** 0 → A, 26 → AA. */
export function columnName(index: number): string {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

const STYLES = { plain: 0, editable: 1, head: 2 };
const wrap = '<alignment vertical="top" wrapText="1"/>';
const fill = (rgb: string) => `<fill><patternFill patternType="solid"><fgColor rgb="${rgb}"/><bgColor indexed="64"/></patternFill></fill>`;
const styles = `${HEAD}<styleSheet xmlns="${MAIN}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fill('FFFFF8DC')}${fill('FFE7E0D0')}</fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FFBFB59F"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="49" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1">${wrap}</xf><xf numFmtId="49" fontId="0" fillId="2" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1" applyProtection="1">${wrap}<protection locked="0"/></xf><xf numFmtId="49" fontId="1" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${wrap}</xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

function cellXml({ text, editable, head }: Cell, name: string): string {
  if (text.length > MAX_CELL) throw new RangeError(`Cell ${name} is longer than ${MAX_CELL} characters.`);
  const style = head ? STYLES.head : editable ? STYLES.editable : STYLES.plain;
  return text ? `<c r="${name}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${cellText(text)}</t></is></c>` : `<c r="${name}" s="${style}"/>`;
}

function sheetXml({ columns, rows, locked, frozenRows, choices }: Sheet, first: boolean): string {
  const view = frozenRows ? `<pane ySplit="${frozenRows}" topLeftCell="A${frozenRows + 1}" activePane="bottomLeft" state="frozen"/>` : '';
  const cols = columns.map(({ width, hidden }, i) => `<col min="${i + 1}" max="${i + 1}" width="${width}"${hidden ? ' hidden="1"' : ''} customWidth="1"/>`).join('');
  const body = rows.map((row, i) => `<row r="${i + 1}">${row.map((cell, k) => cellXml(cell, `${columnName(k)}${i + 1}`)).join('')}</row>`).join('');
  const last = rows.length;
  const visible = columns.findIndex((c) => c.hidden);
  return [
    `${HEAD}<worksheet xmlns="${MAIN}"><sheetViews><sheetView${first ? ' tabSelected="1"' : ''} workbookViewId="0">${view}</sheetView></sheetViews>`,
    cols && `<cols>${cols}</cols>`,
    `<sheetData>${body}</sheetData>`,
    // Widths, heights and the filter can still be changed. Without a password: it guards against mistakes, not against people.
    locked && '<sheetProtection sheet="1" objects="1" scenarios="1" formatColumns="0" formatRows="0" autoFilter="0"/>',
    frozenRows && last > 1 && `<autoFilter ref="A${frozenRows}:${columnName((visible < 0 ? columns.length : visible) - 1)}${last}"/>`,
    choices && last > 1 &&
      `<dataValidations count="1"><dataValidation type="list" allowBlank="1" showErrorMessage="1" sqref="${columnName(choices.column)}2:${columnName(choices.column)}${last}"><formula1>'${escapeXml(choices.sheet)}'!$A$1:$A$${choices.rows}</formula1></dataValidation></dataValidations>`,
    '</worksheet>',
  ]
    .filter(Boolean)
    .join('');
}

export function writeXlsx(sheets: readonly Sheet[]): Uint8Array<ArrayBuffer> {
  const part = (name: string, type: string) => `<Override PartName="/xl/${name}" ContentType="${TYPE}.${type}+xml"/>`;
  const relation = (id: number, type: string, target: string) => `<Relationship Id="rId${id}" Type="${OFFICE}/${type}" Target="${target}"/>`;
  const files: Record<string, string> = {
    '[Content_Types].xml': `${HEAD}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${part('workbook.xml', 'sheet.main')}${part('styles.xml', 'styles')}${sheets.map((_, i) => part(`worksheets/sheet${i + 1}.xml`, 'worksheet')).join('')}</Types>`,
    '_rels/.rels': `${HEAD}<Relationships xmlns="${PACKAGE}/relationships">${relation(1, 'officeDocument', 'xl/workbook.xml')}</Relationships>`,
    'xl/workbook.xml': `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${OFFICE}"><sheets>${sheets.map((s, i) => `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}"${s.hidden ? ' state="hidden"' : ''} r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${HEAD}<Relationships xmlns="${PACKAGE}/relationships">${sheets.map((_, i) => relation(i + 1, 'worksheet', `worksheets/sheet${i + 1}.xml`)).join('')}${relation(sheets.length + 1, 'styles', 'styles.xml')}</Relationships>`,
    'xl/styles.xml': styles,
  };
  sheets.forEach((sheet, i) => (files[`xl/worksheets/sheet${i + 1}.xml`] = sheetXml(sheet, i === 0)));
  return zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)])), { level: 6 });
}
