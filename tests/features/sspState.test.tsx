/**
 * The state of an SSP on its page (ADR-0078): panel with the figures of the dashboard and where they lead, technical ids only
 * in the Metadata tab, status labels, filter by status, the editor's rows, and the catalog the baseline lacks.
 * Covers TEST-SSPSTATE-02. Decision IDs: ADR-0078, ADR-0055, ADR-0060, ADR-0063.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { createAssessmentResults, withResultRow } from '@/data/assessmentResultsGeneration';
import { LIBRARY_RAW_BASE } from '@/config';
import { SspDetailPage } from '@/features/ssps/SspDetailPage';
import { SspEditorPage } from '@/features/ssps/SspEditorPage';
import { SspStatePanel } from '@/features/ssps/SspStatePanel';
import type { SspImplementedRequirement, SystemSecurityPlan } from '@/models/ssp';
import type { OscalArtifact, OscalArtifactType } from '@/models/oscalBase';
import { ToastProvider } from '@/shared/toast';
import { seed, storedPlan } from './assessmentFixtures';

const today = new Date().toISOString().slice(0, 10);
const metadata = (title: string) => ({ title, version: '1.0', oscalVersion: '1.2.3', lastModified: '2026-12-20T10:00:00Z' });

let ssp: SystemSecurityPlan;
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  ssp = (await seed()).good;
});

const requirement = (controlId: string, ...states: (string | undefined)[]): SspImplementedRequirement => ({
  uuid: crypto.randomUUID(),
  controlId,
  byComponents: states.map((state) => ({
    uuid: crypto.randomUUID(),
    componentUuid: ssp.systemImplementation.components[0]!.uuid,
    description: `How ${controlId} is done`,
    ...(state ? { implementationStatus: { state } } : {}),
  })),
});
async function save(...implementedRequirements: SspImplementedRequirement[]) {
  await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').update(ssp.uuid, {
    ...ssp,
    controlImplementation: { description: 'x', implementedRequirements },
  });
}
const create = (type: OscalArtifactType, artifact: OscalArtifact) =>
  ArtifactRepository.forType(type).create({ uuid: artifact.uuid, type, origin: 'user', artifact });

function Address() {
  return <output data-testid="address">{useLocation().search}</output>;
}
const open = (search = '', page = '') =>
  render(
    <ToastProvider>
      <MemoryRouter initialEntries={[`/ssps/${ssp.uuid}${page}${search}`]}>
        <Address />
        <Routes>
          <Route path="/ssps/:uuid" element={<SspDetailPage />} />
          <Route path="/ssps/:uuid/edit" element={<SspEditorPage />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  );
const figure = async (id: string, text: string) => {
  await waitFor(() => expect(screen.getByTestId(`ring-figure-${id}`)).toHaveTextContent(text));
  return screen.getByTestId(`ring-figure-${id}`);
};

describe('state panel (TEST-SSPSTATE-02)', () => {
  it('counts what is required, and names baseline, last assessment and groups', async () => {
    await save(requirement('K1', 'implemented'), requirement('K2', 'partial'), requirement('GONE', 'planned'));
    open();
    const implemented = await figure('implemented', '50 %');
    expect(implemented).toHaveTextContent('1 of 2 controls');
    expect(within(implemented).getByRole('link')).toHaveAttribute('href', expect.stringContaining('tab=control-implementation'));
    await figure('assessed', '0 %');
    expect(await screen.findByRole('link', { name: 'Basis' })).toHaveAttribute('href', expect.stringMatching(/^\/profiles\//));
    expect(screen.getByTestId('ssp-fact-assessed')).toHaveTextContent('never');
    expect(screen.getByTestId('ssp-fact-groups')).toHaveTextContent('Extern');
    // Nothing to open: no link that leads nowhere.
    for (const id of ['assessed', 'open', 'overdue']) expect(within(screen.getByTestId(`ring-figure-${id}`)).queryByRole('link')).toBeNull();
  });

  it('figures lead to the one document they come from, or to the list if there are several', async () => {
    await save(requirement('K1', 'implemented'), requirement('K2', 'implemented'));
    const plan = await storedPlan('Run A', ssp.uuid);
    const results = withResultRow(createAssessmentResults({ plan, title: 'R' }), 'K1', {
      state: 'not-satisfied', evidence: '', evidenceHref: '', date: today, title: 'K1',
    });
    await create('assessmentResults', results);
    const poam = (uuid: string) =>
      ({
        uuid,
        metadata: metadata(uuid),
        importSsp: { href: '#r' },
        backMatter: { resources: [{ uuid: 'r', documentIds: [{ identifier: ssp.uuid }] }] },
        poamItems: [{ uuid: `${uuid}-i`, title: 'Fix', description: 'x' }],
      }) as unknown as OscalArtifact;

    const view = open();
    const assessed = await figure('assessed', '50 %');
    expect(within(assessed).getByRole('link')).toHaveAttribute('href', `/assessment-results/${results.uuid}`);
    expect(screen.getByTestId('ssp-state')).toHaveTextContent('failed controls without a POA&M');
    view.unmount();

    await create('planOfActionAndMilestones', poam('p1'));
    const second = open();
    expect(within(await figure('open', '1')).getByRole('link')).toHaveAttribute('href', '/poams/p1');
    expect(within(screen.getByTestId('ring-figure-overdue')).queryByRole('link')).toBeNull();
    expect(screen.getByTestId('ssp-state')).not.toHaveTextContent('failed controls without a POA&M');
    second.unmount();

    await create('planOfActionAndMilestones', poam('p2'));
    open();
    expect(within(await figure('open', '2')).getByRole('link')).toHaveAttribute('href', `/poams?ssp=${ssp.uuid}`);
  });

  it('says "…" while it loads, and "—" without controls: never a zero that is not true', async () => {
    const view = render(
      <MemoryRouter>
        <SspStatePanel state={null} />
      </MemoryRouter>,
    );
    expect(screen.getByTestId('ssp-state')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByTestId('ssp-state')).not.toHaveTextContent(/\d/);
    view.unmount();
    await save();
    const empty = open();
    await figure('implemented', '0 of 2 controls'); // its baseline asks for two (ADR-0098 §1)
    empty.unmount();
    ssp = { ...ssp, importProfile: { href: '#nowhere' } };
    await save();
    open();
    await figure('implemented', '—');
  });

  it('names the controls of the baseline it lacks, and adds them (ADR-0098 §1)', async () => {
    await save(requirement('K1', 'implemented'));
    open('?tab=control-implementation');
    await figure('implemented', '1 of 2 controls');
    expect(screen.getByRole('link', { name: '1 controls of the baseline are missing' })).toBeInTheDocument();
    expect(screen.getAllByTestId('ssp-missing-control').map((li) => li.textContent)).toEqual([expect.stringContaining('K2')]);
    await userEvent.setup().click(screen.getByTestId('ssp-missing-add'));
    await waitFor(() => expect(screen.queryByTestId('ssp-missing')).toBeNull());
    expect(await screen.findAllByTestId('ssp-requirement')).toHaveLength(2);
    const stored = (await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').get(ssp.uuid))!.artifact;
    expect(stored.controlImplementation.implementedRequirements.map((r) => r.controlId)).toEqual(['K1', 'K2']);
  });

  it('shows what is described statement by statement, and asks for the reason of "not applicable" (ADR-0098 §3–§4)', async () => {
    const [by] = requirement('K1', 'implemented').byComponents!;
    await save(
      { uuid: crypto.randomUUID(), controlId: 'K1', statements: [{ uuid: crypto.randomUUID(), statementId: 'K1_stm', byComponents: [by!] }] },
      { ...requirement('K2', 'not-applicable'), byComponents: requirement('K2', 'not-applicable').byComponents!.map((b) => ({ ...b, description: '' })) },
    );
    open('?tab=control-implementation');
    expect(await screen.findByTestId('ssp-statement')).toHaveTextContent('How K1 is done');
    expect(screen.getByTestId('ssp-by-component-no-reason')).toBeInTheDocument();
    await figure('implemented', '1 of 2 controls');
  });

  it('technical ids are in the Metadata tab only', async () => {
    open('?tab=characteristics');
    const page = await screen.findByTestId('ssp-detail');
    expect(page).not.toHaveTextContent(ssp.uuid);
    expect(page).toHaveTextContent('version 1.0');
    await userEvent.setup().click(screen.getByTestId('tab-metadata'));
    expect(screen.getByTestId('metadata-uuid')).toHaveTextContent(ssp.uuid);
    expect(screen.getByTestId('metadata-origin')).toHaveTextContent('own document');
  });
});

describe('status of the controls (TEST-SSPSTATE-02)', () => {
  const rows = () => screen.queryAllByTestId('ssp-requirement').map((r) => within(r).getAllByTestId('status-label').map((l) => l.textContent));

  it('labels every component, also without a status, with one OSCAL does not know, and a control without components', async () => {
    await save(requirement('K1', 'implemented', undefined, 'in-review'), requirement('K2'));
    open('?tab=control-implementation');
    await screen.findAllByTestId('ssp-requirement');
    expect(rows()).toEqual([['✓ Implemented', '? Unspecified', 'in-review'], ['? Unspecified']]);
  });

  it('filters by status; the counts add up; the filter is in the address', async () => {
    await save(requirement('K1', 'implemented', 'partial'), requirement('K2', 'implemented'), requirement('GONE', 'implemented'));
    const user = userEvent.setup();
    open('?tab=control-implementation');
    const filter = await screen.findByTestId('ssp-status-filter');
    expect(within(filter).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'All 3', '½ Partial 1', '✓ Implemented 1', '⊘ No longer a requirement 1',
    ]);
    await user.click(within(filter).getByRole('button', { name: /Partial/ }));
    expect(rows()).toEqual([['✓ Implemented', '½ Partial']]);
    expect(within(filter).getByRole('button', { name: /Partial/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('address')).toHaveTextContent('?tab=control-implementation&status=partial');
    await user.click(within(filter).getByRole('button', { name: /No longer/ }));
    expect(screen.getByTestId('ssp-requirement')).toHaveAttribute('data-requirement-state', 'removed');
    await user.click(within(filter).getByRole('button', { name: /All/ }));
    expect(rows()).toHaveLength(3);
    expect(screen.getByTestId('address')).toHaveTextContent(/^\?tab=control-implementation$/);
  });

  it('an address with a filter works; an unknown one shows everything, an empty one says so', async () => {
    await save(requirement('K1', 'planned'), requirement('K2', 'implemented'));
    const view = open('?tab=control-implementation&status=planned');
    await waitFor(() => expect(rows()).toHaveLength(1));
    view.unmount();
    const second = open('?tab=control-implementation&status=nonsense');
    await screen.findByTestId('ssp-status-filter');
    expect(rows()).toHaveLength(2);
    second.unmount();
    open('?tab=control-implementation&status=partial');
    expect(await screen.findByTestId('tab-empty')).toBeInTheDocument();
    expect(within(screen.getByTestId('ssp-status-filter')).getByRole('button', { name: /Partial/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('editor: the row of a control says its least complete status, and follows a change', async () => {
    await save(requirement('K1', 'implemented'), requirement('GONE', 'implemented'));
    const user = userEvent.setup();
    open('?tab=control-implementation', '/edit');
    await waitFor(() => expect(screen.getAllByTestId('ir-row')[1]).toHaveAttribute('data-requirement-state', 'removed'));
    const [row, gone] = screen.getAllByTestId('ir-summary');
    expect(within(row!).getByTestId('status-label')).toHaveTextContent('Implemented');
    expect(within(gone!).queryByTestId('status-label')).toBeNull();
    await user.click(row!);
    await user.selectOptions(screen.getByDisplayValue('Implemented'), 'planned');
    expect(within(row!).getByTestId('status-label')).toHaveTextContent('Planned');
  });
});

it('offers the catalog its own baseline needs, not the one of another profile', async () => {
  const importing = (uuid: string, path: string) =>
    ({ uuid, metadata: metadata(uuid), imports: [{ href: `${LIBRARY_RAW_BASE}${path}`, includeAll: {} }] }) as unknown as OscalArtifact;
  const profile = '88888888-0000-4000-8000-000000000001';
  await create('profile', importing(profile, 'control_layer/Risikomanagement/BSI-Anforderungen-zum-Risikomanagement-catalog.json'));
  await create('profile', importing('88888888-0000-4000-8000-000000000002', 'control_layer/Mindeststandard-TLS/Entwurf-Mindeststandard-TLS-catalog.json'));
  ssp = { ...ssp, backMatter: { resources: [{ uuid: ssp.importProfile.href.slice(1), documentIds: [{ identifier: profile }] }] } };
  await save(requirement('K1', 'implemented'));
  open();
  const offers = await screen.findByTestId('missing-library-catalogs');
  expect(offers).toHaveTextContent('Risikomanagement');
  expect(within(offers).getAllByRole('button')).toHaveLength(1);
});
