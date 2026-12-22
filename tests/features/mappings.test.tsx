/**
 * Mapping collections in the UI (ADR-0071): upload, list, read page with search, relationship filter,
 * label-only marker and unmapped controls; no editor; found again after a reload; a mapping of BSI's size opens fast enough.
 * Decision IDs: ADR-0001, ADR-0071, ADR-0047. Covers TEST-MAP-02.
 */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { parseOscalUpload } from '@/data/fileIo';
import { MappingDetailPage } from '@/features/mappings/MappingDetailPage';
import { MappingsListPage } from '@/features/mappings/MappingsListPage';
import { useMappingsStore } from '@/features/mappings/store';
import type { Catalog } from '@/models/catalog';
import type { MappingCollection } from '@/models/mappingCollection';

const text = readFileSync('tests/data/mapping-collection-minimal.json', 'utf-8');
const minimal = () => parseOscalUpload(text).record.artifact as MappingCollection;

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  useMappingsStore.setState(useMappingsStore.getInitialState());
});

async function store(artifact: MappingCollection) {
  await act(async () => {
    await ArtifactRepository.forType<MappingCollection>('mappingCollection').create({ uuid: artifact.uuid, type: 'mappingCollection', origin: 'user', artifact });
  });
}
async function storeTarget(controls: Catalog['controls']) {
  const uuid = '44444444-0000-4000-8000-0000000000f2';
  await ArtifactRepository.forType<Catalog>('catalog').create({
    uuid,
    type: 'catalog',
    origin: 'user',
    artifact: { uuid, metadata: { title: 'Catalog B', version: '1', oscalVersion: '1.2.3' }, controls },
  });
}
function open(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/mappings" element={<MappingsListPage />} />
        <Route path="/mappings/:uuid" element={<MappingDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );
  return userEvent.setup();
}

it('upload, list, open', async () => {
  const user = open('/mappings');
  expect(await screen.findByTestId('mapping-empty')).toBeInTheDocument();
  await user.upload(screen.getByTestId('mapping-upload-input'), new File([text], 'm.json', { type: 'application/json' }));
  const item = await screen.findByTestId('mapping-item');
  await user.click(within(item).getByRole('link', { name: 'House rules to catalog' }));
  expect(await screen.findByTestId('mapping-detail')).toBeInTheDocument();
  expect(screen.queryByTestId('artifact-edit')).not.toBeInTheDocument();
  expect(screen.getByTestId('download-artifact')).toBeInTheDocument();
});

describe('read page', () => {
  it('shows each row with the control found, filters by text and relationship', async () => {
    await storeTarget([{ id: 'AC-1', title: 'Access control' }]);
    await store(minimal());
    const user = open('/mappings/44444444-0000-4000-8000-000000000001?tab=mappings');
    const rows = await screen.findAllByTestId('mapping-row');
    expect(rows).toHaveLength(2);
    await waitFor(() => expect(screen.getAllByTestId('mapping-row')[0]).toHaveTextContent(/H1.*subset of.*AC-1.*Access control.*Only for servers/));
    expect(screen.getByTestId('mapping-sides')).toHaveTextContent(/House rules.*Catalog B/);
    await user.type(screen.getByTestId('mapping-search'), 'access');
    await waitFor(() => expect(screen.getAllByTestId('mapping-row')).toHaveLength(1));
    await user.clear(screen.getByTestId('mapping-search'));
    await user.selectOptions(screen.getByTestId('mapping-relationship'), 'equal-to');
    await waitFor(() => expect(screen.getAllByTestId('mapping-row')).toHaveLength(1));
    expect(screen.getByTestId('mapping-row')).toHaveTextContent('AC.9');
    await user.type(screen.getByTestId('mapping-search'), 'nothing like this');
    expect(await screen.findByTestId('mapping-no-match')).toBeInTheDocument();
  });

  it('marks a control found by its label only', async () => {
    await storeTarget([{ id: 'other', title: 'Renumbered', props: [{ name: 'label', value: 'AC-1' }] }]);
    await store(minimal());
    open('/mappings/44444444-0000-4000-8000-000000000001?tab=mappings');
    expect(await screen.findByTestId('mapping-by-label')).toHaveTextContent('Renumbered');
  });

  it('lists the controls without a counterpart, and how the mapping was made', async () => {
    await store(minimal());
    const user = open('/mappings/44444444-0000-4000-8000-000000000001?tab=gaps');
    await user.click(await screen.findByTestId('mapping-gap-source-0-toggle'));
    expect(screen.getByTestId('mapping-gap-source-0-body')).toHaveTextContent(/H3.*H4/);
    await user.click(screen.getByTestId('tab-provenance'));
    expect(screen.getByTestId('mapping-provenance')).toHaveTextContent('Compared line by line.');
  });

  it("opens a mapping of BSI's size (1,185 rows) within budget", async () => {
    const big = minimal();
    const [m] = big.mappings;
    m!.maps = Array.from({ length: 1185 }, (_, i) => ({ ...m!.maps[0]!, uuid: crypto.randomUUID(), sources: [{ type: 'control', idRef: `S${i}` }] }));
    await storeTarget(Array.from({ length: 1000 }, (_, i) => ({ id: `AC-${i}`, title: `Control ${i}` })));
    await store(big);
    const start = performance.now();
    open(`/mappings/${big.uuid}?tab=mappings`);
    await waitFor(() => expect(screen.getAllByTestId('mapping-row')).toHaveLength(1185), { timeout: 5000 });
    expect(performance.now() - start).toBeLessThan(5000);
  }, 10_000);
});
