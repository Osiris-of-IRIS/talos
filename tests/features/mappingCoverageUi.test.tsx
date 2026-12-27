/**
 * The Coverage tab of a mapping (totals, filter, SSP and group scope, what is behind a result) and the dashboard's line
 * per mapping. Decision IDs: ADR-0001, ADR-0073, ADR-0034, ADR-0037. Covers TEST-MAPUSE-04.
 */
import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { setSspGroupIds } from '@/data/sspGroupMembership';
import { createSspGroup } from '@/data/sspGroupRepository';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { MappingDetailPage } from '@/features/mappings/MappingDetailPage';
import { catalogRecord, control, item, mappingRecord, sspRecord, uuidOf } from '../data/mappingFixtures';

vi.mock('@/data/threatCatalogLoader', () => ({ loadThreatCatalog: vi.fn(async () => ({ fromCache: false, rows: [] })) }));

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});

const mapping = mappingRecord(
  [
    ['5.1', 'equal-to', [item('OLD.1', 1)]],
    ['5.2', 'subset-of', [item('OLD.1', 1)]],
    ['5.3', 'equal-to', [item('OLD.2', 2)]],
  ],
  { unmapped: ['9.9'] },
);

/** SSP a (in the subgroup): control 1 implemented. SSP b: control 1 and 2 planned. */
async function seed() {
  await ArtifactRepository.forType('catalog').create(catalogRecord([control('A.1', 1), control('A.2', 2)]));
  await ArtifactRepository.forType('mappingCollection').create(structuredClone(mapping));
  await createSspGroup({ uuid: 'g', title: 'Site' });
  await createSspGroup({ uuid: 'g1', title: 'Building', parentGroupUuid: 'g' });
  const a = sspRecord('a', { [`_${uuidOf(1)}`]: 'implemented' });
  setSspGroupIds(a.artifact, ['g1']);
  await ArtifactRepository.forType('systemSecurityPlan').create(a);
  await ArtifactRepository.forType('systemSecurityPlan').create(sspRecord('b', { [`_${uuidOf(1)}`]: 'planned', [`_${uuidOf(2)}`]: 'planned' }));
}

function open(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/mappings/:uuid" element={<MappingDetailPage />} />
        <Route path="/dashboard" element={<DashboardPage />} />
      </Routes>
    </MemoryRouter>,
  );
  return userEvent.setup();
}
const count = (level: string) => screen.getByTestId(`coverage-count-${level}`).textContent;

it('Coverage tab: totals, scope, filter, targets with their SSPs', async () => {
  await seed();
  const user = open(`/mappings/${mapping.uuid}?tab=coverage`);
  await waitFor(() => expect(count('open')).toMatch(/^3/));
  expect(screen.getByTestId('coverage-mapped')).toHaveTextContent('3');
  expect(screen.getAllByTestId('coverage-row')).toHaveLength(3); // not the one without counterpart

  // the group reaches SSP a through its subgroup
  await user.selectOptions(screen.getByTestId('coverage-scope'), 'Site');
  await waitFor(() => expect(count('full')).toBe('1 (33 %)'));
  expect(count('broader')).toBe('1 (33 %)');
  expect(count('not-in-ssp')).toBe('1 (33 %)');
  expect(count('no-counterpart')).toBe('1');

  await user.selectOptions(screen.getByTestId('coverage-filter'), 'broader');
  const row = screen.getByTestId('coverage-row');
  expect(row).toHaveTextContent(/5\.2.*please check.*subset of.*A\.1.*implemented.*SSP a/i);
  expect(within(row).getByRole('link', { name: 'SSP a' })).toHaveAttribute('href', '/ssps/a');

  await user.selectOptions(screen.getByTestId('coverage-filter'), 'no-counterpart');
  expect(screen.getByTestId('coverage-row')).toHaveTextContent('9.9');
  await user.selectOptions(screen.getByTestId('coverage-filter'), 'partial');
  expect(screen.queryByTestId('coverage-row')).toBeNull();

  await user.selectOptions(screen.getByTestId('coverage-scope'), 'SSP b');
  await waitFor(() => expect(count('open')).toMatch(/^3/));
});

it('without SSPs the tab says so', async () => {
  await ArtifactRepository.forType('mappingCollection').create(structuredClone(mapping));
  open(`/mappings/${mapping.uuid}?tab=coverage`);
  expect(await screen.findByTestId('coverage-no-ssps')).toBeInTheDocument();
});

it('dashboard: one line per mapping, over all SSPs, linking to the tab', async () => {
  await seed();
  const user = open('/dashboard?tab=standards');
  expect(await screen.findByRole('link', { name: 'Other standard: 0 %, 3 still to do' })).toHaveAttribute('href', `/mappings/${mapping.uuid}?tab=coverage`);
  await user.click(screen.getByTestId('dashboard-standards-by-level-toggle'));
  const row = await screen.findByTestId(`dashboard-standards-row-${mapping.uuid}`);
  expect([...row.querySelectorAll('td')].map((c) => c.textContent)).toEqual(['Other standard', '3', '0', '0', '0', '3', '0', '0', '1']);
  expect(within(row).getByRole('link')).toHaveAttribute('href', `/mappings/${mapping.uuid}?tab=coverage`);
});

it('dashboard: what does not apply is not part of the share', async () => {
  await seed();
  const na = sspRecord('c', { [`_${uuidOf(2)}`]: 'not-applicable' });
  const repo = ArtifactRepository.forType('systemSecurityPlan');
  await repo.delete('b');
  await repo.create(na);
  open('/dashboard?tab=standards');
  // 5.1 is covered, 5.2 by a wider control, 5.3 does not apply: one of two.
  expect(await screen.findByRole('link', { name: /^Other standard: 50 %, 1 .*, 1 / })).toBeInTheDocument();
});

it('dashboard without a mapping says how to get one', async () => {
  open('/dashboard?tab=standards');
  expect(await screen.findByTestId('dashboard-standards-empty')).toBeInTheDocument();
});
