/**
 * The implementation of SSPs as an Excel file and back (ADR-0109 §2–§7): which rows it has, what counts as a change, a conflict or a mistake,
 * and one new version per SSP. Decision IDs: ADR-0001, ADR-0109, ADR-0092, ADR-0100. Covers TEST-EXCEL-01.
 */
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { ArtifactRepository } from '@/data/artifactRepository';
import { _resetDbForTests } from '@/data/db';
import { readXlsx } from '@/data/xlsxRead';
import { writeXlsx, type Cell, type Sheet } from '@/data/xlsxWrite';
import { accept } from '@/features/automation/accept';
import { refreshAutomation, useAutomation, type ImplementationProposal } from '@/features/automation/store';
import { proposeFromExcel } from '@/features/ssps/excel/load';
import { sheetsOf } from '@/features/ssps/excel/save';
import { UserError } from '@/models/appMessage';
import type { ByComponent, SystemSecurityPlan } from '@/models/ssp';
import { seed } from '../features/assessmentFixtures';

const t = (key: string, params: Record<string, unknown> = {}) => `${key}${Object.values(params).join('')}`;
const ssps = () => ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');
let uuid = '';
let other = '';
const FILE = { name: 'web.xlsx', person: '' };

const by = (status?: string, description = '', remarks?: string): Omit<ByComponent, 'componentUuid'> => ({ uuid: crypto.randomUUID(), description, ...(status ? { implementationStatus: { state: status, ...(remarks ? { remarks } : {}) } } : {}) }) as Omit<ByComponent, 'componentUuid'>;
async function change(id: string, edit: (ssp: SystemSecurityPlan) => void) {
  const { artifact } = (await ssps().get(id))!;
  edit(artifact);
  await ssps().update(id, artifact);
}
const describeFirst = (id: string, ...all: ReturnType<typeof by>[]) =>
  change(id, (ssp) => {
    const { components } = ssp.systemImplementation;
    while (components.length < all.length) components.push({ uuid: crypto.randomUUID(), type: 'software', title: `Tool ${components.length}`, description: 'x', status: { state: 'operational' } });
    ssp.controlImplementation.implementedRequirements[0]!.byComponents = all.map((b, i) => ({ ...b, componentUuid: components[i]!.uuid }));
  });
const now = async (id = uuid) => (await ssps().get(id))!.artifact.controlImplementation.implementedRequirements;

/** Saves, lets somebody edit the rows below the head, and gives the file back. */
async function edited(edit: (rows: Cell[][]) => void, ids = [uuid], change?: (sheets: Sheet[]) => void) {
  const { sheets } = await sheetsOf(ids.map((id) => ({ uuid: id })), t);
  const [head, ...rows] = sheets[0]!.rows;
  edit(rows);
  sheets[0]!.rows = [head!, ...rows];
  change?.(sheets);
  return writeXlsx(sheets);
}
const [SYSTEM, CONTROL, REQUIRES, COMPONENT, STATUS, DESCRIPTION, REMARKS, NOTE] = [0, 1, 2, 3, 4, 5, 6, 7];
const set = (rows: Cell[][], row: number, column: number, text: string) => (rows[row]![column] = { ...rows[row]![column]!, text });
const proposals = () => useAutomation.getState().proposals as ImplementationProposal[];

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  await refreshAutomation();
  const fixture = await seed();
  uuid = fixture.good.uuid;
  other = (await ssps().getAll()).find((r) => r.uuid !== uuid)!.uuid;
  await describeFirst(uuid, by('planned', 'As is'));
});

describe('the file', () => {
  it('has a row per control and component with what is required; only three columns can be edited', async () => {
    await describeFirst(uuid, by('planned', 'As is', 'Soon'), by('implemented', 'Tool'));
    const { sheets, rows } = await sheetsOf([{ uuid }], t);
    const [head, ...body] = sheets[0]!.rows;
    expect(rows).toBe(body.length);
    expect(head!.every((c) => c.head)).toBe(true);
    expect(body.map((r) => [r[SYSTEM]!.text, r[STATUS]!.text, r[DESCRIPTION]!.text, r[REMARKS]!.text])).toEqual([
      ['Web 1', 'implementation_status_planned', 'As is', 'Soon'],
      ['Web 1', 'implementation_status_implemented', 'Tool', ''],
      ['Web 1', '', '', ''],
    ]);
    expect(body[0]![CONTROL]!.text).toContain('K1');
    expect(body[0]![REQUIRES]!.text).not.toBe('');
    expect(body[1]![COMPONENT]!.text).toBe('Tool 1');
    // What nobody described yet stands at the system itself.
    expect(body[2]![COMPONENT]!.text).toBe('This system');
    expect(body[0]!.flatMap((c, i) => (c.editable ? [i] : []))).toEqual([STATUS, DESCRIPTION, REMARKS]);
    expect(sheets[0]!).toMatchObject({ locked: true, frozenRows: 1 });
    expect(sheets[0]!.columns.map((c) => Boolean(c.hidden))).toEqual([...Array(8).fill(false), ...Array(4).fill(true)]);
  });

  it('several systems on one sheet; the filter says which controls', async () => {
    const { sheets } = await sheetsOf([{ uuid }, { uuid: other }], t);
    expect(new Set(sheets[0]!.rows.slice(1).map((r) => r[SYSTEM]!.text)).size).toBe(2);
    const second = (await now())[1]!.uuid;
    const one = await sheetsOf([{ uuid, only: new Set([second]) }], t);
    expect(one.sheets[0]!.rows).toHaveLength(2);
  });

  it('what is described statement by statement, or is too long for Excel, can only be read', async () => {
    await change(uuid, (ssp) => {
      const [first, second] = ssp.controlImplementation.implementedRequirements;
      const component = ssp.systemImplementation.components[0]!.uuid;
      delete first!.byComponents;
      first!.statements = [{ uuid: crypto.randomUUID(), statementId: 'K1_stm', byComponents: [{ ...by('implemented', 'Part'), componentUuid: component }] }];
      second!.byComponents = [{ ...by('implemented', 'x'.repeat(40_000)), componentUuid: component }];
    });
    const [, first, second] = (await sheetsOf([{ uuid }], t)).sheets[0]!.rows;
    for (const row of [first!, second!]) expect(row.some((c) => c.editable)).toBe(false);
    expect(first![NOTE]!.text).toBe('excel_locked_statements');
    expect(second![NOTE]!.text).toBe('excel_locked_long');
    expect(second![DESCRIPTION]!.text.length).toBeLessThanOrEqual(32_767);
  });
});

describe('what comes back', () => {
  it('nothing changed: nothing is proposed', async () => {
    expect(await proposeFromExcel(await edited(() => undefined), FILE)).toMatchObject({ changed: 0, conflicts: 0, emptied: 0, problems: [] });
    expect(proposals()).toEqual([]);
  });

  it('proposes status, description and reason; sorted and missing rows do no harm', async () => {
    const file = await edited((rows) => {
      set(rows, 0, STATUS, ' IMPLEMENTATION_STATUS_NOT-APPLICABLE ');
      set(rows, 0, REMARKS, 'We have none.');
      set(rows, 1, STATUS, 'implementation_status_implemented');
      set(rows, 1, DESCRIPTION, 'New\r\ntext');
      rows.reverse();
    });
    expect(await proposeFromExcel(file, { name: 'web.xlsx', person: ' Ines ' })).toMatchObject({ changed: 2, conflicts: 0, problems: [] });
    const [second, first] = proposals();
    expect(first).toMatchObject({ kind: 'implementation', source: 'Ines', reason: 'web.xlsx', fromFile: true, before: { status: 'planned', description: 'As is', remarks: '' }, after: { status: 'not-applicable', description: 'As is', remarks: 'We have none.' } });
    expect(second!.after).toEqual({ status: 'implemented', description: 'New\ntext', remarks: '' });
    expect(first!.conflict).toBeUndefined();
    // The same file again adds nothing.
    await proposeFromExcel(file, FILE);
    expect(proposals()).toHaveLength(2);
    // A part of the rows only.
    expect(await proposeFromExcel(await edited((rows) => rows.splice(0, 1)), FILE)).toMatchObject({ changed: 0, problems: [] });
  });

  it('who changed another field in TALOS meanwhile loses nothing; the same field is a conflict', async () => {
    const file = await edited((rows) => set(rows, 0, DESCRIPTION, 'From the file'));
    await describeFirst(uuid, by('implemented', 'As is'));
    expect(await proposeFromExcel(file, FILE)).toMatchObject({ changed: 1, conflicts: 0 });
    expect(proposals()[0]).toMatchObject({ before: { status: 'implemented' }, after: { status: 'implemented', description: 'From the file' } });
    await describeFirst(uuid, by('implemented', 'From TALOS'));
    expect(await proposeFromExcel(file, FILE)).toMatchObject({ changed: 0, conflicts: 1 });
    expect(proposals()[1]).toMatchObject({ conflict: true, before: { description: 'From TALOS' }, after: { description: 'From the file' } });
    // Both wrote the same: nothing to do.
    await describeFirst(uuid, by('implemented', 'From the file'));
    expect(await proposeFromExcel(file, FILE)).toMatchObject({ changed: 0, conflicts: 0 });
  });

  it('an emptied cell changes nothing, and is counted', async () => {
    const file = await edited((rows) => {
      set(rows, 0, DESCRIPTION, '');
      set(rows, 0, STATUS, '  ');
    });
    expect(await proposeFromExcel(file, FILE)).toMatchObject({ changed: 0, emptied: 1, problems: [] });
  });

  it('names the rows it can not take, and takes the others', async () => {
    await describeFirst(uuid, by('planned', 'As is'), by('planned', 'b'), by('planned', 'c'), by('planned', 'd'));
    const file = await edited((rows) => {
      set(rows, 0, STATUS, 'done');
      set(rows, 1, DESCRIPTION, 'twice');
      set(rows, 2, DESCRIPTION, 'fine');
      set(rows, 4, REMARKS, 'A reason without a status');
      rows.push(rows[1]!.map((c) => ({ ...c })));
      rows.push(rows[3]!.map((c, i) => ({ ...c, text: i > 7 ? '' : c.text })));
      rows.push(rows[3]!.map((c, i) => ({ ...c, text: i === 9 ? crypto.randomUUID() : i === DESCRIPTION ? 'changed' : c.text })));
      // Nobody changed this one: that it is gone is no loss.
      rows.push(rows[3]!.map((c, i) => ({ ...c, text: i === 9 ? crypto.randomUUID() : c.text })));
      rows.push([]);
    });
    const result = await proposeFromExcel(file, FILE);
    expect(result.changed).toBe(1);
    expect(result.problems.map((p) => [p.row, p.reason])).toEqual([[2, 'status'], [3, 'twice'], [6, 'no-status'], [7, 'twice'], [8, 'new'], [9, 'unknown']]);
  });

  it('refuses a change in a row that can only be read, and a formula', async () => {
    await change(uuid, (ssp) => {
      const [first] = ssp.controlImplementation.implementedRequirements;
      first!.statements = [{ uuid: crypto.randomUUID(), statementId: 'K1_stm', byComponents: [{ ...by('implemented', 'Part'), componentUuid: ssp.systemImplementation.components[0]!.uuid }] }];
    });
    const file = await edited((rows) => set(rows, 0, DESCRIPTION, 'x'));
    expect((await proposeFromExcel(file, FILE)).problems).toEqual([expect.objectContaining({ row: 2, reason: 'locked' })]);
    const sheets = readXlsx(await edited(() => undefined));
    sheets[0]!.rows[2]!.cells[DESCRIPTION] = { text: '', formula: true };
    expect((await proposeFromExcel(sheets, FILE)).problems).toEqual([expect.objectContaining({ row: 3, reason: 'formula' })]);
  });

  it('refuses a file that is not one of ours, has other columns, or a newer format', async () => {
    const code = (run: Promise<unknown>) => run.then(() => 'accepted', (e: unknown) => (e as UserError).code);
    expect(await code(proposeFromExcel(writeXlsx([{ name: 'A', columns: [], rows: [[{ text: 'x' }]] }]), FILE))).toBe('excel-not-ours');
    expect(await code(proposeFromExcel(await edited(() => undefined, [uuid], (s) => s[0]!.rows.forEach((r) => r.unshift({ text: '' }))), FILE))).toBe('excel-columns');
    expect(await code(proposeFromExcel(await edited(() => undefined, [uuid], (s) => (s[0]!.rows[0]![11] = { text: 'talos-excel-2' })), FILE))).toBe('excel-newer');
  });

  it('refuses a file about systems that are not in this workspace', async () => {
    const file = await edited((rows) => set(rows, 0, DESCRIPTION, 'x'));
    await ssps().delete(uuid);
    await expect(proposeFromExcel(file, FILE)).rejects.toMatchObject({ code: 'excel-other-workspace' });
  });

  it('stores nothing when there would be too many open proposals', async () => {
    useAutomation.setState({ proposals: Array.from({ length: 999 }, () => ({ state: 'open' }) as ImplementationProposal) });
    const file = await edited((rows) => rows.slice(0, 2).forEach((_r, i) => set(rows, i, DESCRIPTION, 'n')));
    await expect(proposeFromExcel(file, FILE)).rejects.toMatchObject({ code: 'excel-too-many' });
  });
});

describe('accepted', () => {
  it('all changes of a system are one version, and its history says from whom', async () => {
    const file = await edited((rows) => {
      set(rows, 0, STATUS, 'implementation_status_not-applicable');
      set(rows, 0, REMARKS, 'We have none.');
      set(rows, 1, STATUS, 'implementation_status_implemented');
      set(rows, 1, DESCRIPTION, 'Done');
    });
    await proposeFromExcel(file, { name: 'web.xlsx', person: 'Ines' });
    const before = (await ssps().get(uuid))!.artifact.metadata.revisions?.length ?? 0;
    await accept(proposals().map((p) => p.id));
    expect(proposals().map((p) => p.state)).toEqual(['accepted', 'accepted']);
    const [first, second] = await now();
    expect(first!.byComponents![0]!.implementationStatus).toEqual({ state: 'not-applicable', remarks: 'We have none.' });
    expect(second!.byComponents![0]).toMatchObject({ description: 'Done', implementationStatus: { state: 'implemented' } });
    const revisions = (await ssps().get(uuid))!.artifact.metadata.revisions!;
    expect(revisions).toHaveLength(before + 1);
    expect(revisions[0]!.remarks).toContain('proposed by Ines: web.xlsx');
    expect(revisions[0]!.remarks).toMatch(/K1[^]*K2/);
  });

  it('one that no longer fits is outdated, the others are taken over', async () => {
    await proposeFromExcel(await edited((rows) => [0, 1].forEach((i) => set(rows, i, DESCRIPTION, 'n'))), FILE);
    await describeFirst(uuid, by('planned', 'Changed meanwhile'));
    await accept(proposals().map((p) => p.id));
    expect(proposals().map((p) => p.state)).toEqual(['outdated', 'accepted']);
    expect((await now())[0]!.byComponents![0]!.description).toBe('Changed meanwhile');
  });

  it('of two rows of one control each changes its own component', async () => {
    await describeFirst(uuid, by('planned', 'a'), by('planned', 'b'));
    await proposeFromExcel(await edited((rows) => set(rows, 1, DESCRIPTION, 'B')), FILE);
    await accept(proposals().map((p) => p.id));
    expect((await now())[0]!.byComponents!.map((b) => b.description)).toEqual(['a', 'B']);
  });

  it('a reason that was changed in TALOS meanwhile is not overwritten', async () => {
    await describeFirst(uuid, by('not-applicable', 'a', 'Old'));
    await proposeFromExcel(await edited((rows) => set(rows, 0, REMARKS, 'From the file')), FILE);
    await describeFirst(uuid, by('not-applicable', 'a', 'From TALOS'));
    await accept(proposals().map((p) => p.id));
    expect(proposals()[0]!.state).toBe('outdated');
    expect((await now())[0]!.byComponents![0]!.implementationStatus!.remarks).toBe('From TALOS');
  });

  it('of a control the SSP names twice, the right one changes', async () => {
    await change(uuid, (ssp) => {
      const all = ssp.controlImplementation.implementedRequirements;
      all.push({ ...structuredClone(all[0]!), uuid: crypto.randomUUID() });
    });
    await proposeFromExcel(await edited((rows) => set(rows, 2, DESCRIPTION, 'Second')), FILE);
    await accept(proposals().map((p) => p.id));
    expect((await now()).filter((r) => r.controlId === 'K1').map((r) => r.byComponents![0]!.description)).toEqual(['As is', 'Second']);
  });
});
