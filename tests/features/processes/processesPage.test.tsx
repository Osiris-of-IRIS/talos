/**
 * The pages of the business processes (ADR-0110): add one, take over a proposal, rate information, pass the need on, keep an asset lower,
 * bring it into SSPs, CSV. Decision IDs: ADR-0001, ADR-0110, ADR-0086. Covers TEST-NEED-04.
 */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { IDBFactory } from 'fake-indexeddb';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { ArtifactRepository } from '@/data/artifactRepository';
import { _resetDbForTests } from '@/data/db';
import { loadProcessData, saveProcess, setImpact, useProcessData } from '@/data/processStore';
import { useAssetsStore } from '@/features/assets/store';
import { buildAssetInventoryItem } from '@/features/bootstrap/planBuilders';
import { ProcessFormPage } from '@/features/processes/ProcessFormPage';
import { ProcessesPage } from '@/features/processes/ProcessesPage';
import { SspDetailPage } from '@/features/ssps/SspDetailPage';
import { createBlankSsp } from '@/features/ssps/blank';
import type { Asset } from '@/models/asset';
import type { BusinessProcess } from '@/models/businessProcess';
import type { SystemSecurityPlan } from '@/models/ssp';
import { ToastProvider } from '@/shared/toast';

const asset = (assetId: string, over: Partial<Asset> = {}): Asset => ({ assetId, name: `Asset ${assetId}`, assetType: 't', description: '', securitySensitivityLevel: 'normal', informationTypes: '', ...over });
const PROCESS: BusinessProcess = {
  uuid: 'u1', id: 'P1', name: 'Sales', responsible: 'Head', purpose: 'Sells', assets: ['A1'], informationTypes: ['Customers'],
  needs: { confidentiality: { need: 'high', reason: 'Law' }, integrity: { need: 'normal', reason: '' }, availability: { need: 'normal', reason: '' } },
};
const assets = () => useAssetsStore.getState().assets;
const open = (path: string) =>
  render(
    <ToastProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/processes" element={<ProcessesPage />} />
          <Route path="/processes/new" element={<ProcessFormPage />} />
          <Route path="/processes/:uuid" element={<ProcessFormPage />} />
          <Route path="/ssps/:uuid" element={<SspDetailPage />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  );

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  useProcessData.setState({ data: null });
  useAssetsStore.setState({ assets: [], assetTypes: [] });
  await useAssetsStore.getState().saveAssets([asset('A1', { runsOn: 'S1', informationTypes: 'Customers, Orders' }), asset('S1')]);
});

it('adds a process with the need TALOS proposes; what is required is named until it is there', async () => {
  await setImpact('Customers', 'confidentiality', 'moderate');
  open('/processes/new');
  const save = await screen.findByTestId('process-save');
  expect(save).toBeDisabled();
  expect(save).toHaveAccessibleDescription(/ID, Name/);
  await userEvent.type(screen.getByTestId('process-id'), 'P1');
  await userEvent.type(screen.getByTestId('process-name'), 'Sales');
  await userEvent.click(within(screen.getByTestId('process-assets')).getByRole('checkbox', { name: 'A1 Asset A1' }));
  await userEvent.click(screen.getByTestId('process-information-add'));
  expect(screen.getByTestId('process-information')).toHaveValue('Customers, Orders');

  const goal = screen.getByTestId('process-need-confidentiality');
  await userEvent.selectOptions(screen.getByTestId('process-need-confidentiality-level'), 'normal');
  expect(save).toHaveAccessibleDescription(/a reason for Confidentiality/); // against the proposal
  await userEvent.click(within(goal).getByRole('button'));
  expect(screen.getByTestId('process-need-confidentiality-level')).toHaveValue('high');
  expect(screen.getByTestId('process-need-confidentiality-reason')).toHaveValue('Information types: Customers');
  expect(screen.queryByTestId('process-need-confidentiality-proposal')).toBeNull();
  await userEvent.click(save);

  const row = await screen.findByTestId('process-row');
  expect(row).toHaveTextContent('P1 Sales');
  expect(row).toHaveTextContent('who is responsible, the purpose, the protection need');
  expect((await loadProcessData()).processes[0]).toMatchObject({ assets: ['A1'], needs: { confidentiality: { need: 'high' } } });
});

it('does not take an id twice, and deletes after a question', async () => {
  await saveProcess(PROCESS);
  open('/processes/new');
  await userEvent.type(await screen.findByTestId('process-id'), 'P1');
  await userEvent.type(screen.getByTestId('process-name'), 'Other');
  expect(screen.getByTestId('process-id')).toHaveAccessibleDescription('Another process has this ID.');
  expect(screen.getByTestId('process-save')).toBeDisabled();
});

it('deletes a process after a question', async () => {
  await saveProcess(PROCESS);
  vi.spyOn(globalThis, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  open('/processes/u1');
  await userEvent.click(await screen.findByTestId('process-delete'));
  expect((await loadProcessData()).processes).toHaveLength(1);
  await userEvent.click(screen.getByTestId('process-delete'));
  await screen.findByTestId('processes-empty');
});

it('saves the impact of an information type at once', async () => {
  open('/processes?tab=information');
  const rows = await screen.findAllByTestId('information-row');
  expect(rows).toHaveLength(2);
  await userEvent.selectOptions(within(rows[0]!).getByRole('combobox', { name: 'Customers: Integrity' }), 'high');
  await waitFor(async () => expect((await loadProcessData()).ratings).toMatchObject([{ name: 'Customers', impact: { integrity: 'high' } }]));
});

it('changes assets only when asked, keeps one lower with a reason, and takes that back', async () => {
  await saveProcess(PROCESS);
  open('/processes?tab=assets');
  const raise = await screen.findByTestId('need-raise');
  expect(within(raise).getAllByTestId('need-row')[1]).toHaveTextContent('P1, through Asset A1');
  expect(screen.getByTestId('need-apply')).toBeDisabled();
  expect(assets().every((a) => a.securitySensitivityLevel === 'normal')).toBe(true);

  await userEvent.click(within(raise).getByRole('checkbox', { name: /Asset S1/ }));
  await userEvent.click(screen.getByTestId('need-keep'));
  expect(screen.getByTestId('decision-confirm')).toBeDisabled();
  await userEvent.type(screen.getByTestId('need-keep-reason'), 'Only a terminal');
  await userEvent.click(screen.getByTestId('decision-confirm'));
  expect(await screen.findByTestId('need-kept')).toHaveTextContent('Asset S1 (Confidentiality): Only a terminal');

  await userEvent.click(screen.getByTestId('need-raise-all'));
  await userEvent.click(screen.getByTestId('need-apply'));
  await screen.findByTestId('need-nothing');
  expect(assets().map((a) => a.securitySensitivityLevel)).toEqual(['hoch', 'normal']);

  await userEvent.click(screen.getByTestId('need-kept-undo'));
  expect(await screen.findByTestId('need-raise')).toHaveTextContent('Asset S1');
});

it('names SSPs that say something else, updates them, and the SSP shows the need', async () => {
  const ssp = createBlankSsp();
  ssp.metadata.title = 'Shop';
  ssp.systemImplementation.inventoryItems = [buildAssetInventoryItem(asset('A1'), undefined)];
  const repo = ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');
  await repo.create({ uuid: ssp.uuid, type: 'systemSecurityPlan', origin: 'user', artifact: ssp });
  await useAssetsStore.getState().saveAssets([asset('A1', { securitySensitivityLevel: 'hoch', confidentiality: 'hoch', integrity: 'normal', availability: 'normal' })]);
  const { unmount } = open('/processes?tab=assets');
  expect(await screen.findByTestId('need-ssps')).toHaveTextContent('Shop');
  await userEvent.click(screen.getByTestId('need-ssps-update'));
  await waitFor(() => expect(screen.queryByTestId('need-ssps')).toBeNull());
  unmount();
  open(`/ssps/${ssp.uuid}?tab=system`);
  for (const tab of await screen.findAllByRole('tab')) if (!screen.queryByTestId('ssp-need')) await userEvent.click(tab);
  expect(screen.getByTestId('ssp-need')).toHaveTextContent('Protection need: hoch (Confidentiality: hoch, Integrity: normal, Availability: normal)');
});

it('loads a CSV file, says what is wrong with one, and marks assets that are gone', async () => {
  open('/processes');
  const input = await screen.findByTestId('processes-load');
  await userEvent.upload(input, new File(['id,name\nP1,\n'], 'a.csv', { type: 'text/csv' }));
  expect(await screen.findByText(/"name"/)).toBeInTheDocument();
  await userEvent.upload(input, new File(['id,name,assets\nP7,Buying,"A1, GONE"\n'], 'a.csv', { type: 'text/csv' }));
  expect(await screen.findByTestId('process-row')).toHaveTextContent('assets that are not in the list (GONE)');
});
