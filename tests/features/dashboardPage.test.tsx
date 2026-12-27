/**
 * Management Dashboard page (ADR-0034, ADR-0035, ADR-0060): Control Coverage, Risk Coverage and
 * Assessment State, each on its tab (ADR-0115); Assessment State counts findings within the months the settings say.
 * Covers TEST-DASH-04, TEST-DASH-06.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, act, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import type { SystemSecurityPlan } from '@/models/ssp';
import type { Catalog } from '@/models/catalog';

vi.mock('@/data/threatCatalogLoader', () => ({
  loadThreatCatalog: vi.fn(async () => ({
    fromCache: false,
    rows: [
      { id: 'T1', title: 'Threat One', definition: '', uuid: 't1' },
      { id: 'T2', title: 'Threat Two', definition: '', uuid: 't2' },
    ],
  })),
}));

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});

const ASSESSMENTS = '/dashboard?tab=assessments';
const THREATS = '/dashboard?tab=implementation&view=threats';
const Address = () => <output data-testid="address">{useLocation().search}</output>;
/** `address`: which tab (ADR-0115). */
function renderPage(address = '/dashboard?tab=implementation') {
  return render(
    <MemoryRouter initialEntries={[address]}>
      <DashboardPage />
    </MemoryRouter>,
  );
}

async function seedSsp(uuid: string, title: string, artifact: Partial<SystemSecurityPlan>) {
  await ArtifactRepository.forType('systemSecurityPlan').create({
    uuid,
    type: 'systemSecurityPlan',
    origin: 'user',
    artifact: { uuid, metadata: { title, version: '1.0.0', oscalVersion: '1.2.2' }, ...artifact },
  });
}

async function seedCatalog(uuid: string, controls: Catalog['controls']) {
  await ArtifactRepository.forType('catalog').create({
    uuid,
    type: 'catalog',
    origin: 'user',
    artifact: { uuid, metadata: { title: 'Catalog', version: '1.0.0', oscalVersion: '1.2.2' }, controls },
  });
}

describe('DashboardPage — Assessment State (ADR-0060)', () => {
  it('without SSPs shows the empty state; with SSPs but no results every control is never assessed', async () => {
    renderPage(ASSESSMENTS);
    expect(await screen.findByTestId('dashboard-assessment-empty')).toHaveTextContent(/No system security plans yet/);
  });

  it('counts a recorded finding per SSP within the configured months, with the window and POA&M counts', async () => {
    const { seed, storedPlan } = await import('./assessmentFixtures');
    const { createAssessmentResults, withResultRow } = await import('@/data/assessmentResultsGeneration');
    const { updateUserSettings, _resetUserSettingsForTests } = await import('@/data/userSettingsStore');
    _resetUserSettingsForTests();
    const today = new Date().toISOString().slice(0, 10);
    let webUuid = '';
    await act(async () => {
      const { good } = await seed();
      webUuid = good.uuid;
      const plan = await storedPlan('Run A', good.uuid);
      let ar = createAssessmentResults({ plan, title: 'R' });
      ar = withResultRow(ar, 'K1', { state: 'not-satisfied', evidence: '', evidenceHref: '', date: today, title: 'K1' });
      ar = withResultRow(ar, 'K2', { state: 'satisfied', evidence: '', evidenceHref: '', date: '2000-01-01', title: 'K2' });
      await ArtifactRepository.forType('assessmentResults').create({ uuid: ar.uuid, type: 'assessmentResults', origin: 'user', artifact: ar });
      await updateUserSettings((s) => ({ ...s, assessment: { currentForMonths: 6 } }));
    });
    const user = userEvent.setup();
    renderPage(ASSESSMENTS);
    await user.click(await screen.findByTestId('dashboard-assessment-totals-info-toggle'));
    expect(await screen.findByTestId('dashboard-assessment-window')).toHaveTextContent('at most 6 month(s) old');
    await user.click(screen.getByTestId('dashboard-assessment-by-ssp-toggle'));
    const row = await screen.findByTestId(`dashboard-assessment-row-${webUuid}`);
    // K1 current and not satisfied, K2 outdated (2000)
    await waitFor(() => expect(row.querySelectorAll('td')[2]!.textContent).toBe('1'));
    const cells = [...row.querySelectorAll('td')].map((c) => c.textContent);
    expect(cells.slice(1, 7)).toEqual(['0', '1', '1', '0', '50 %', today]);
  });
});

describe('DashboardPage — Control Coverage empty state', () => {
  it('shows the SSP empty-state hint when the workspace has no SSPs', async () => {
    renderPage();
    expect(await screen.findByTestId('dashboard-control-empty')).toHaveTextContent(/No system security plans yet/);
  });
});

describe('DashboardPage — Control Coverage with data', () => {
  it('renders one bar for the whole workspace with its numbers in the legend', async () => {
    await seedSsp('ssp-a', 'SSP A', {
      controlImplementation: {
        description: '',
        implementedRequirements: [
          {
            uuid: 'r1',
            controlId: 'C-1',
            byComponents: [{ componentUuid: 'c1', uuid: 'bc1', description: '', implementationStatus: { state: 'implemented' } }],
          },
        ],
      },
    });

    renderPage();
    // Its numbers stand in the legend, so nothing repeats them below.
    const chart = await screen.findByRole('group', { name: 'Workspace-wide control counts by implementation stage' });
    expect(chart).toHaveTextContent(/1 implemented.*0 partial or alternative.*0 still to do/);
  });

  it('keeps the By-SSP breakdown collapsed by default, expandable on demand', async () => {
    await seedSsp('ssp-a', 'SSP A', {
      controlImplementation: {
        description: '',
        implementedRequirements: [
          {
            uuid: 'r1',
            controlId: 'C-1',
            byComponents: [{ componentUuid: 'c1', uuid: 'bc1', description: '', implementationStatus: { state: 'implemented' } }],
          },
        ],
      },
    });
    await seedSsp('ssp-b', 'SSP B', {
      controlImplementation: { description: '', implementedRequirements: [{ uuid: 'r2', controlId: 'C-2', byComponents: [] }] },
    });

    renderPage();
    await screen.findByTestId('dashboard-control-by-ssp');
    expect(screen.queryByTestId('dashboard-control-table')).not.toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByTestId('dashboard-control-by-ssp-toggle'));

    const table = await screen.findByTestId('dashboard-control-table');
    const rowA = screen.getByTestId('dashboard-control-row-ssp-a');
    expect(rowA).toHaveTextContent('SSP A');
    expect(rowA).toHaveTextContent('1'); // total
    const rowB = screen.getByTestId('dashboard-control-row-ssp-b');
    expect(rowB).toHaveTextContent('SSP B');
    expect(table).not.toHaveTextContent('No system security plans yet');
  });
});

describe('DashboardPage — Risk Coverage (ADR-0035)', () => {
  it('renders the averaged totals chart, mounted with the risk-specific aria-label', async () => {
    await seedSsp('ssp-a', 'SSP A', {
      controlImplementation: { description: '', implementedRequirements: [] },
    });

    renderPage(THREATS);
    expect(await screen.findByTestId('dashboard-risk-chart')).toHaveAttribute(
      'aria-label',
      'Threats addressed on average per SSP, by category',
    );
  });

  it('keeps the risk By-SSP breakdown collapsed by default, expandable on demand, with per-SSP bucket counts', async () => {
    await seedCatalog('cat-1', [
      { id: 'C1', title: 'C1', props: [{ name: 'sec_level', value: 'normal-SdT' }, { name: 'threats', value: 'T1' }] },
    ]);
    await seedSsp('ssp-a', 'SSP A', {
      controlImplementation: {
        description: '',
        implementedRequirements: [
          {
            uuid: 'r1',
            controlId: 'C1',
            byComponents: [{ componentUuid: 'c1', uuid: 'bc1', description: '', implementationStatus: { state: 'implemented' } }],
          },
        ],
      },
    });
    await seedSsp('ssp-b', 'SSP B', {
      controlImplementation: { description: '', implementedRequirements: [] },
    });

    renderPage(THREATS);
    await screen.findByTestId('dashboard-risk-by-ssp');
    expect(screen.queryByTestId('dashboard-risk-table')).not.toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByTestId('dashboard-risk-by-ssp-toggle'));

    const table = await screen.findByTestId('dashboard-risk-table');
    // SSP A: T1 fully implemented -> full; T2 untagged by any control -> unmapped.
    const rowA = screen.getByTestId('dashboard-risk-row-ssp-a');
    expect(rowA).toHaveTextContent('SSP A');
    await user.click(screen.getByTestId('dashboard-threats-info-toggle'));
    // SSP B does not have to meet C1: both unmapped, and it is left out of the average (ADR-0098 §5).
    expect(screen.getByTestId('dashboard-risk-without')).toHaveTextContent('1');
    const rowB = screen.getByTestId('dashboard-risk-row-ssp-b');
    expect(rowB).toHaveTextContent('SSP B');
    expect(table).not.toHaveTextContent('No system security plans yet');
  });

  it('lists the threats, each with a link to its controls in every catalog that has some (ADR-0035 §4a)', async () => {
    const tagged = (id: string) => ({ id, title: id, props: [{ name: 'threats', value: 'T1' }] });
    await seedCatalog('cat-1', [tagged('C1')]);
    await seedCatalog('cat-2', [tagged('C2')]);
    await seedSsp('ssp-a', 'SSP A', { controlImplementation: { description: '', implementedRequirements: [] } });
    renderPage(THREATS);
    await userEvent.setup().click(await screen.findByTestId('dashboard-risk-by-threat-toggle'));
    const [first, second] = await screen.findAllByTestId('dashboard-threat-row');
    expect(first).toHaveTextContent('T1 Threat One');
    const links = within(first!).getAllByRole('link');
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '/catalogs/cat-1?tab=controls&threats=T1',
      '/catalogs/cat-2?tab=controls&threats=T1',
    ]);
    expect(links[0]).toHaveAccessibleName('Catalog: controls for T1 Threat One');
    expect(second).toHaveTextContent('T2 Threat Two');
    expect(second).toHaveTextContent('No control');
    expect(within(second!).queryByRole('link')).not.toBeInTheDocument();
  });

  it('opens the threats again when one comes back from the catalog: it is in the address', async () => {
    await seedSsp('ssp-a', 'SSP A', { controlImplementation: { description: '', implementedRequirements: [] } });
    render(<MemoryRouter initialEntries={['/dashboard?group=g1&tab=implementation&view=threats&open=threats']}><DashboardPage /><Address /></MemoryRouter>);
    expect(await screen.findAllByTestId('dashboard-threat-row')).toHaveLength(2);
    await userEvent.setup().click(screen.getByTestId('dashboard-risk-by-threat-toggle'));
    expect(screen.queryByTestId('dashboard-threat-row')).not.toBeInTheDocument();
    expect(screen.getByTestId('address')).toHaveTextContent('?group=g1&tab=implementation&view=threats');
    expect(screen.getByTestId('address')).not.toHaveTextContent('open=');
  });
});

describe('DashboardPage — tables on a phone, and from a threat to the SSPs (ADR-0079, ADR-0035 §4b)', () => {
  const tagged = { id: 'C1', title: 'C1', props: [{ name: 'threats', value: 'T1' }] };
  beforeEach(async () => {
    await seedCatalog('cat-1', [tagged]);
    // Only a control the SSP has to meet can be uncovered (ADR-0098 §5).
    await seedSsp('ssp-a', 'SSP A', { controlImplementation: { description: '', implementedRequirements: [{ uuid: 'r1', controlId: 'C1' }] } });
  });

  it.each(['control', 'risk', 'assessment'])('the table "%s" by SSP can become blocks: every cell names its column', async (name) => {
    renderPage({ control: undefined, risk: THREATS, assessment: ASSESSMENTS }[name]);
    await userEvent.setup().click(await screen.findByTestId(`dashboard-${name}-by-ssp-toggle`));
    const table = await screen.findByTestId(`dashboard-${name}-table`);
    expect(table.closest('.stackable-frame')).toHaveClass('stackable-frame--named');
    const headers = within(table).getAllByRole('columnheader').map((h) => h.textContent);
    const cells = within(table).getAllByRole('row')[1]!.querySelectorAll('td');
    expect([...cells].map((c) => c.dataset.label)).toEqual(headers);
  });

  it('a number lists its SSPs, each with a link to its controls against this threat; a zero is no button', async () => {
    renderPage(THREATS);
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('dashboard-risk-by-threat-toggle'));
    const [row] = await screen.findAllByTestId('dashboard-threat-row');
    const button = within(row!).getByRole('button');
    expect(button).toHaveAccessibleName('1 – T1 Threat One: Uncovered');
    await user.click(button);
    expect(within(row!).getByRole('link', { name: 'SSP A' })).toHaveAttribute('href', '/ssps/ssp-a?tab=control-implementation&threats=T1');
  });
});
