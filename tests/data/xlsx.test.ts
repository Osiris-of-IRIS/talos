/**
 * Writing and reading `.xlsx` files without a library (ADR-0109 §1, §8): what is written can be read again, by us and after another program
 * saved it; what a file from outside must not do. Decision IDs: ADR-0001, ADR-0109. Covers TEST-XLSX-01.
 */
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readXlsx } from '@/data/xlsxRead';
import { MAX_CELL, writeXlsx, type Sheet } from '@/data/xlsxWrite';
import { UserError } from '@/models/appMessage';

const NASTY = ['=1+1', '+49 30', 'a <b> & "c" ]]>', 'line 1\nline 2', '  spaces  ', 'äöü ß 🏛', '_x0041_ stays', 'tab\there', 'null\u0000 and \u0008 go'];
const sheet = (rows: string[][], more: Partial<Sheet> = {}): Sheet => ({ name: 'One', columns: [{ width: 10 }, { width: 20 }], rows: rows.map((r) => r.map((text) => ({ text }))), ...more });
const textsOf = (bytes: Uint8Array, index = 0) => readXlsx(bytes)[index]!.rows.map((r) => r.cells.map((c) => c?.text));

const parts = (files: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)])));
/** As Excel writes it: shared strings, rich text, empty cells left out. */
const excel = (sheetXml: string, more: Record<string, string> = {}) =>
  parts({
    'xl/workbook.xml': '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="A" sheetId="1" r:id="rId7"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId7" Type="x/worksheet" Target="/xl/worksheets/first.xml"/></Relationships>',
    'xl/worksheets/first.xml': sheetXml,
    ...more,
  });
const data = (rows: string) => `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`;
const code = (run: () => unknown) => {
  try {
    run();
  } catch (e) {
    return e instanceof UserError ? e.code : String(e);
  }
  return 'accepted';
};

describe('what is written', () => {
  it('can be read again, whatever the text', () => {
    const bytes = writeXlsx([sheet(NASTY.map((text) => [text, '']))]);
    const read = textsOf(bytes).map((r) => r[0]);
    expect(read.slice(0, -1)).toEqual(NASTY.slice(0, -1));
    expect(read.at(-1)).toBe('null and  go');
    // Text, never a formula.
    expect(strFromU8(unzipSync(bytes)['xl/worksheets/sheet1.xml']!)).not.toContain('<f>');
  });

  it('locks what is not editable, hides columns and sheets, and offers the words of another sheet', () => {
    const bytes = writeXlsx([
      { ...sheet([['Status', 'id'], ['', 'x']]), locked: true, frozenRows: 1, columns: [{ width: 10 }, { width: 1, hidden: true }], rows: [[{ text: 'Status', head: true }, { text: 'id', head: true }], [{ text: '', editable: true }, { text: 'x' }]], choices: { column: 0, sheet: 'Words', rows: 3 } },
      sheet([['a'], ['b'], ['c']], { name: 'Words', hidden: true }),
    ]);
    const files = unzipSync(bytes);
    const xml = strFromU8(files['xl/worksheets/sheet1.xml']!);
    expect(xml).toMatch(/<sheetProtection sheet="1"/);
    expect(xml).toMatch(/<col min="2" max="2"[^>]*hidden="1"/);
    expect(xml).toContain('sqref="A2:A2"');
    expect(xml).toContain("<formula1>'Words'!$A$1:$A$3</formula1>");
    expect(strFromU8(files['xl/workbook.xml']!)).toMatch(/name="Words"[^>]*state="hidden"/);
    const doc = new DOMParser().parseFromString(xml, 'text/xml');
    const styles = [...doc.querySelectorAll('c')].map((c) => c.getAttribute('s'));
    expect(styles[2]).not.toBe(styles[3]);
    // An empty cell that can be edited has to be there, or it would be locked.
    expect(styles).toHaveLength(4);
  });

  it('refuses a text Excel would cut off', () => {
    expect(() => writeXlsx([sheet([['x'.repeat(MAX_CELL + 1)]])])).toThrow(RangeError);
    expect(textsOf(writeXlsx([sheet([['x'.repeat(MAX_CELL)]])]))[0]![0]).toHaveLength(MAX_CELL);
  });
});

describe('files of other programs', () => {
  it('shared strings, rich text without its phonetic part, numbers, and cells that are left out', () => {
    const bytes = excel(data('<row r="2"><c r="A2" t="s"><v>1</v></c><c r="C2"><v>42</v></c></row><row r="5"><c r="B5" t="str"><v>s</v></c></row>'), {
      'xl/sharedStrings.xml': '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>no</t></si><si><r><t>Rich </t></r><r><t>text_x000D_</t></r><rPh sb="0" eb="1"><t>phon</t></rPh></si></sst>',
    });
    const [first] = readXlsx(bytes);
    expect(first!.name).toBe('A');
    expect(first!.rows.map((r) => [r.number, r.cells.map((c) => c?.text)])).toEqual([[2, ['Rich text\r', undefined, '42']], [5, [undefined, 's']]]);
  });

  it('elements with a prefix', () => {
    const xml = '<x:worksheet xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><x:sheetData><x:row r="1"><x:c r="A1" t="inlineStr"><x:is><x:t>p</x:t></x:is></x:c></x:row></x:sheetData></x:worksheet>';
    expect(textsOf(excel(xml))).toEqual([['p']]);
  });

  it('a formula is marked, and its result is not used as text', () => {
    const [first] = readXlsx(excel(data('<row r="1"><c r="A1" t="str"><f>HYPERLINK("http://x")</f><v>click</v></c></row>')));
    expect(first!.rows[0]!.cells[0]).toEqual({ text: '', formula: true });
  });

  it('what LibreOffice made of a file of ours', () => {
    const sheets = readXlsx(new Uint8Array(readFileSync(join(__dirname, 'xlsx/saved-by-libreoffice.xlsx'))));
    expect(sheets.map((s) => s.name)).toEqual(['One', 'Words']);
    expect(sheets[0]!.rows.map((r) => r.cells[0]?.text)).toEqual(NASTY.slice(0, -1));
  });
});

describe('files nobody should send', () => {
  it.each([
    ['no zip', () => readXlsx(strToU8('PK nothing')), 'excel-file-invalid'],
    ['a zip that is no workbook', () => readXlsx(parts({ 'a.txt': 'x' })), 'excel-file-invalid'],
    ['broken XML', () => readXlsx(excel('<worksheet><sheetData>')), 'excel-file-invalid'],
    ['a document type, which can blow up', () => readXlsx(excel(`<!DOCTYPE x [<!ENTITY a "b">]>${data('<row r="1"/>')}`)), 'excel-file-invalid'],
    ['one that is too large', () => readXlsx(new Uint8Array(11 * 1024 * 1024)), 'excel-file-too-large'],
    ['one that is too large when unpacked', () => readXlsx(excel(data(' '.repeat(2000))), { unpacked: 1000 }), 'excel-file-too-large'],
    ['too many rows', () => readXlsx(excel(data('<row r="1"/><row r="2"/><row r="3"/>')), { rows: 2 }), 'excel-file-too-large'],
    ['a sheet outside of the workbook', () => readXlsx(excel(data(''), { 'xl/_rels/workbook.xml.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId7" Target="http://evil/x.xml" TargetMode="External"/></Relationships>' })), 'excel-file-invalid'],
  ])('%s', (_name, run, expected) => expect(code(run)).toBe(expected));

  it('one that lies about its size when unpacked does not get more memory than it says', () => {
    const bytes = excel(data(' '.repeat(5_000_000) + '<row r="1"/>'));
    const view = new DataView(bytes.buffer, bytes.byteOffset);
    // The central directory (signature PK\1\2) tells the size at offset 24.
    for (let i = 0; i < bytes.length - 4; i++) if (view.getUint32(i, true) === 0x02014b50 && view.getUint32(i + 24, true) > 1_000_000) view.setUint32(i + 24, 100, true);
    expect(code(() => readXlsx(bytes))).toBe('excel-file-invalid');
  });

  it('a column far to the right does not fill the memory', () => {
    const [first] = readXlsx(excel(data('<row r="1"><c r="A1"><v>1</v></c><c r="XFD1"><v>2</v></c><c r="ZZZZZZZ1"><v>3</v></c></row>')));
    expect(first!.rows[0]!.cells).toHaveLength(1);
  });
});
