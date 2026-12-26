/**
 * Pages of the Excel round trip (ADR-0109): saving what the filter shows, loading, what was changed or refused, and accepting all but the
 * conflicts. Decision IDs: ADR-0001, ADR-0109, ADR-0092. Covers TEST-EXCEL-02.
 */
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ArtifactRepository } from '@/data/artifactRepository';
import { _resetDbForTests } from '@/data/db';
import { readXlsx } from '@/data/xlsxRead';
import { writeXlsx } from '@/data/xlsxWrite';
import { Proposals } from '@/features/automation/Proposals';
import { refreshAutomation, useAutomation } from '@/features/automation/store';
import { ExcelPage } from '@/features/ssps/excel/ExcelPage';
import { sheetsOf } from '@/features/ssps/excel/save';
import { SspDetailPage } from '@/features/ssps/SspDetailPage';
import { SspListPage } from '@/features/ssps/SspListPage';
import type { SystemSecurityPlan } from '@/models/ssp';
import { seed } from './assessmentFixtures';

const saved = vi.hoisted(() => ({ files: [] as { blob: Blob; name: string }[] }));
vi.mock('@/data/fileIo', async (original) => ({ ...(await original<object>()), downloadBlob: (blob: Blob, name: string) => saved.files.push({ blob, name }) }));

const ssps = () => ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');
let uuid = '';
const show = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/ssps" element={<SspListPage />} />
        <Route path="/ssps/excel" element={<ExcelPage />} />
        <Route path="/ssps/:uuid" element={<SspDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );
const rowsOfSaved = async () => {
  const buffer = await new Promise<ArrayBuffer>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.readAsArrayBuffer(saved.files.at(-1)!.blob);
  });
  return readXlsx(new Uint8Array(buffer))[0]!.rows.slice(1).map((r) => [r.cells[0]!.text, r.cells[1]!.text]);
};

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  saved.files = [];
  await act(async () => {
    await refreshAutomation();
    const { good } = await seed();
    uuid = good.uuid;
    const [first] = good.controlImplementation.implementedRequirements;
    first!.byComponents = [{ uuid: crypto.randomUUID(), componentUuid: good.systemImplementation.components[0]!.uuid, description: 'As is', implementationStatus: { state: 'planned' } }];
    await ssps().update(uuid, good);
  });
});

describe('saving', () => {
  it('of one SSP: the controls its filter shows, after a word about what the file tells', async () => {
    show(`/ssps/${uuid}?tab=control-implementation&status=planned`);
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('artifact-more-toggle'));
    await user.click(screen.getByTestId('ssp-excel-save'));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(dialog).toHaveTextContent('1 of 2 controls, as the filter shows them'));
    expect(dialog).toHaveTextContent(/weaknesses/);
    await user.click(within(dialog).getByTestId('excel-save'));
    await waitFor(() => expect(saved.files).toHaveLength(1));
    expect(saved.files[0]!.name).toMatch(/^talos-web-1-\d{4}-\d\d-\d\d\.xlsx$/);
    expect(await rowsOfSaved()).toEqual([['Web 1', 'K1 Eins']]);
  });

  it('of several SSPs from the list', async () => {
    show('/ssps');
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('ssp-select-all'));
    await user.click(screen.getByTestId('ssp-excel-save'));
    await user.click(within(await screen.findByRole('dialog')).getByTestId('excel-save'));
    await waitFor(() => expect(saved.files).toHaveLength(1));
    expect(new Set((await rowsOfSaved()).map(([system]) => system)).size).toBe(3);
  });
});

describe('loading', () => {
  async function file(edit: (rows: { text: string }[][]) => void, name = 'web.xlsx') {
    const { sheets } = await sheetsOf([{ uuid }], (key) => key);
    edit(sheets[0]!.rows);
    return new File([writeXlsx(sheets)], name);
  }

  it('says what was found and leads to the proposals', async () => {
    show('/ssps/excel');
    const user = userEvent.setup();
    const load = screen.getByTestId('excel-load');
    expect(load).toBeDisabled();
    await user.type(screen.getByTestId('excel-person'), 'Ines Okoye');
    await user.upload(
      screen.getByTestId('excel-file'),
      await file((rows) => {
        rows[1]![5]!.text = 'New';
        rows[2]![4]!.text = 'done';
      }),
    );
    await user.click(load);
    const result = await screen.findByTestId('excel-result');
    expect(result).toHaveTextContent('1 change');
    expect(within(result).getByTestId('excel-problems')).toHaveTextContent(/Row 3.*K2 Zwei.*status/i);
    expect(within(result).getByRole('link', { name: /proposals/i })).toHaveAttribute('href', expect.stringContaining('proposals'));
    expect(useAutomation.getState().proposals[0]).toMatchObject({ source: 'Ines Okoye', reason: 'web.xlsx' });
  });

  it('does not list hundreds of rows that do not fit', async () => {
    show('/ssps/excel');
    const user = userEvent.setup();
    const many = await file((rows) => {
      const [, first] = rows;
      for (let i = 0; i < 60; i++) rows.push(first!.map((c) => ({ ...c })));
    });
    await user.upload(screen.getByTestId('excel-file'), many);
    await user.click(screen.getByTestId('excel-load'));
    const problems = await screen.findByTestId('excel-problems');
    expect(problems).toHaveTextContent('(61)');
    expect(within(problems).getAllByRole('listitem')).toHaveLength(51);
    expect(problems).toHaveTextContent('and 11 more');
  });

  it('says why a file is refused', async () => {
    show('/ssps/excel');
    const user = userEvent.setup();
    await user.upload(screen.getByTestId('excel-file'), new File(['no'], 'x.xlsx'));
    await user.click(screen.getByTestId('excel-load'));
    expect(await screen.findByTestId('excel-error')).toHaveTextContent(/not.*Excel/i);
  });
});

describe('deciding', () => {
  const common = { kind: 'implementation' as const, run: 'r', created: '2026-12-26T10:00:00Z', source: 'Ines', reason: 'web.xlsx', state: 'open' as const, fromFile: true as const };

  it('takes over all but the conflicts at once; the reason is shown', async () => {
    const { artifact } = (await ssps().get(uuid))!;
    const component = { uuid: artifact.systemImplementation.components[0]!.uuid, title: 'This system' };
    const [k1, k2] = artifact.controlImplementation.implementedRequirements;
    const about = { ...common, document: { uuid, title: 'Web 1' }, component };
    act(() =>
      useAutomation.setState({
        proposals: [
          { ...about, id: 'a', control: { id: 'K1', label: 'K1 Eins' }, requirementUuid: k1!.uuid, before: { status: 'planned', description: 'As is', remarks: '' }, after: { status: 'not-applicable', description: 'As is', remarks: 'We have none.' } },
          { ...about, id: 'b', control: { id: 'K2', label: 'K2 Zwei' }, requirementUuid: k2!.uuid, before: { description: 'x', remarks: '' }, after: { description: 'y', remarks: '' }, conflict: true },
        ],
      }),
    );
    await act(async () => void (await (await import('@/data/db')).getDb().then((db) => db.put('settings', { key: 'automation', proposals: useAutomation.getState().proposals } as never))));
    render(<MemoryRouter><Proposals /></MemoryRouter>);
    const [first, second] = screen.getAllByTestId('automation-proposal');
    expect(first).toHaveTextContent('We have none.');
    expect(within(first!).queryByTestId('automation-conflict')).not.toBeInTheDocument();
    expect(within(second!).getByTestId('automation-conflict')).toHaveTextContent(/changed in TALOS/);
    await userEvent.setup().click(screen.getByTestId('automation-accept-all'));
    await waitFor(() => expect(useAutomation.getState().proposals.map((p) => p.state)).toEqual(['accepted', 'open']));
    expect(screen.queryByTestId('automation-accept-all')).not.toBeInTheDocument();
  });
});
