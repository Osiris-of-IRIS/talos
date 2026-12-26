/**
 * The eight document lists share one design (ADR-0077): a row menu with download and delete, deleting asks first and keeps
 * the focus in the list, bulk actions leave out what a filter hides, no origin for the user's own documents; progress,
 * status and last change per type.
 * Covers TEST-LIST-01, TEST-LIST-02. Decision IDs: ADR-0077, ADR-0079.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { ComponentType } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests, type Origin } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import type { OscalArtifact, OscalArtifactType } from '@/models/oscalBase';
import { AssessmentPlansListPage } from '@/features/assessmentPlans/AssessmentPlansListPage';
import { AssessmentResultsListPage } from '@/features/assessmentResults/AssessmentResultsListPage';
import { CatalogsListPage } from '@/features/catalogs/CatalogsListPage';
import { ComponentDefinitionsListPage } from '@/features/componentDefinitions/ComponentDefinitionsListPage';
import { MappingsListPage } from '@/features/mappings/MappingsListPage';
import { PoamsListPage } from '@/features/poams/PoamsListPage';
import { ProfilesListPage } from '@/features/profiles/ProfilesListPage';
import { SspListPage } from '@/features/ssps/SspListPage';
import { ArtifactListPage } from '@/features/shared/artifactList/ArtifactListPage';
import { viewerHref } from '@/config';
import { useProfilesStore } from '@/features/profiles/store';
import * as fileIo from '@/data/fileIo';

const LISTS: [string, OscalArtifactType, string, ComponentType][] = [
  ['catalog', 'catalog', '/catalogs', CatalogsListPage],
  ['profile', 'profile', '/profiles', ProfilesListPage],
  ['mapping', 'mappingCollection', '/mappings', MappingsListPage],
  ['compdef', 'componentDefinition', '/component-definitions', ComponentDefinitionsListPage],
  ['ssp', 'systemSecurityPlan', '/ssps', SspListPage],
  ['ap', 'assessmentPlan', '/assessment-plans', AssessmentPlansListPage],
  ['ar', 'assessmentResults', '/assessment-results', AssessmentResultsListPage],
  ['poam', 'planOfActionAndMilestones', '/poams', PoamsListPage],
];

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});
afterEach(() => vi.restoreAllMocks());

const BODY: Partial<Record<OscalArtifactType, object>> = {
  mappingCollection: { mappings: [], provenance: {} },
  assessmentPlan: { importSsp: { href: '#x' }, reviewedControls: { controlSelections: [{}] } },
  assessmentResults: { importAp: { href: '#x' }, results: [] },
  planOfActionAndMilestones: { poamItems: [] },
};

async function store(type: OscalArtifactType, uuid: string, title: string, extra: object = {}, origin: Origin = 'user', lastModified = '2026-03-04T10:00:00Z', libraryPath?: string) {
  const artifact = { uuid, metadata: { title, version: '1', oscalVersion: '1.2.3', lastModified }, ...BODY[type], ...extra } as OscalArtifact;
  await ArtifactRepository.forType(type).create({ uuid, type, origin, artifact, ...(libraryPath ? { identity: { libraryPath } } : {}) });
}
const open = (Page: ComponentType) =>
  render(
    <MemoryRouter>
      <Page />
    </MemoryRouter>,
  );
const rowOf = async (name: string, title: string) =>
  (await screen.findByRole('link', { name: title })).closest<HTMLElement>(`[data-testid="${name}-item"]`)!;
const menuOf = (row: HTMLElement) => within(row).getByRole('button', { name: /^Actions for/ });

describe.each(LISTS)('%s list (TEST-LIST-01)', (name, type, path, Page) => {
  beforeEach(async () => {
    await store(type, 'u1', 'Alpha');
    await store(type, 'u2', 'Beta', {}, 'library');
  });

  it('a row leads to its document; the origin is named for others only; the date is the one of the document', async () => {
    open(Page);
    const alpha = await rowOf(name, 'Alpha');
    expect(within(alpha).getByRole('link', { name: 'Alpha' })).toHaveAttribute('href', `${path}/u1`);
    expect(alpha).not.toHaveTextContent(/user/);
    expect(within(alpha).queryByTestId('list-origin')).toBeNull();
    expect(within(await rowOf(name, 'Beta')).getByTestId('list-origin')).toHaveTextContent('BSI library');
    expect(within(alpha).getByTestId('list-date')).toHaveTextContent('Mar 4, 2026');
  });

  it('deletes from the menu only after a question, then the focus is on the next row, at last on the heading', async () => {
    const ask = vi.spyOn(globalThis, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
    const user = userEvent.setup();
    open(Page);
    const alpha = await rowOf(name, 'Alpha');
    expect(within(alpha).queryByRole('button', { name: 'Delete' })).toBeNull();
    await user.click(menuOf(alpha));
    await user.click(within(alpha).getByRole('button', { name: 'Delete' }));
    expect(ask).toHaveBeenCalledWith(expect.stringContaining('Alpha'));
    expect(screen.getAllByTestId(`${name}-item`)).toHaveLength(2);

    await user.click(menuOf(alpha));
    await user.click(within(alpha).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.getAllByTestId(`${name}-item`)).toHaveLength(1));
    const beta = await rowOf(name, 'Beta');
    await waitFor(() => expect(menuOf(beta)).toHaveFocus());
    await user.click(menuOf(beta));
    await user.click(within(beta).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByTestId(`${name}-empty`)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus());
  });

  it('downloads one document from its menu, as a draft after the dialog if it is not compliant', async () => {
    const save = vi.spyOn(fileIo, 'downloadArtifact').mockImplementation(() => {});
    const user = userEvent.setup();
    open(Page);
    const alpha = await rowOf(name, 'Alpha');
    await user.click(menuOf(alpha));
    await user.click(within(alpha).getByRole('button', { name: /Download/ }));
    await waitFor(() => expect(save.mock.calls.length + screen.queryAllByTestId('export-dialog').length).toBe(1), { timeout: 4000 });
  });
});

describe('What a row says (TEST-LIST-02)', () => {
  const requirement = (i: number, state: string) => ({
    uuid: `r${i}`,
    controlId: `C${i}`,
    byComponents: [{ componentUuid: 'c', uuid: 'b', description: 'x', implementationStatus: { state } }],
  });
  const ssp = (...states: string[]) => ({ controlImplementation: { description: '', implementedRequirements: states.map((s, i) => requirement(i, s)) } });

  it('SSP: implemented share as in the ring, or no controls', async () => {
    await store('systemSecurityPlan', 's1', 'Mail', ssp('implemented', 'partial', 'not-applicable', 'planned'));
    await store('systemSecurityPlan', 's2', 'Empty', ssp());
    open(SspListPage);
    const mail = await rowOf('ssp', 'Mail');
    const progress = await within(mail).findByTestId('progress');
    expect(progress).toHaveTextContent('33 % implemented');
    expect(progress.querySelectorAll('[data-part]')).toHaveLength(2);
    expect(within(await rowOf('ssp', 'Empty')).getByTestId('progress')).toHaveTextContent('no controls');
  });

  it('results and POA&M: share done, and what is wrong stands out', async () => {
    const { seed, storedPlan } = await import('./assessmentFixtures');
    const { createAssessmentResults, withResultRow } = await import('@/data/assessmentResultsGeneration');
    const { createPoam } = await import('@/data/poamGeneration');
    const { withPoamRow } = await import('@/data/poamRows');
    const { good } = await seed();
    const today = new Date().toISOString().slice(0, 10);
    const plan = await storedPlan('Run A', good.uuid);
    let ar = createAssessmentResults({ plan, title: 'Results' });
    ar = withResultRow(ar, 'K1', { state: 'not-satisfied', evidence: '', evidenceHref: '', date: today, title: 'K1' });
    const stored = await ArtifactRepository.forType('assessmentResults').create({ uuid: ar.uuid, type: 'assessmentResults', origin: 'user', artifact: ar });
    const results = open(AssessmentResultsListPage);
    const row = (await screen.findAllByTestId('ar-item'))[0]!;
    expect(within(row).getByTestId('progress')).toHaveTextContent('50 % assessed');
    expect(row.querySelector('.list-alarm')).toHaveTextContent('1 not satisfied');
    expect(within(row).getByTestId('ar-keyword')).toHaveTextContent('Run A');
    results.unmount();

    let { poam } = createPoam({ results: stored as never, sspUuid: good.uuid, sspTitle: 'x', title: 'Plan', factsOf: () => undefined });
    poam = withPoamRow(poam, 'K1', { owner: '', due: '2020-01-01', status: 'open' });
    await ArtifactRepository.forType('planOfActionAndMilestones').create({ uuid: poam.uuid, type: 'planOfActionAndMilestones', origin: 'user', artifact: poam });
    const poams = open(PoamsListPage);
    const item = await screen.findByTestId('poam-item');
    expect(within(item).getByTestId('progress')).toHaveTextContent('0 % closed');
    expect(item.querySelector('.list-alarm')).toHaveTextContent('1 overdue');
    poams.unmount();

    // The SSP's own row says the same as its POA&M.
    open(SspListPage);
    const system = await rowOf('ssp', good.metadata.title);
    await waitFor(() => expect(system).toHaveTextContent('1 open · 1 overdue'));
  });

  it('no date when the document has no valid one', async () => {
    await store('profile', 'p1', 'Undated', {}, 'user', 'yesterday');
    open(ProfilesListPage);
    expect(within(await rowOf('profile', 'Undated')).queryByTestId('list-date')).toBeNull();
  });

  it('catalogs: the external viewer is in the menu and opens the catalog; one without a public address has none', async () => {
    await store('catalog', 'c1', 'Cat', {}, 'user', undefined, 'control_layer/Cat++.json');
    await store('catalog', 'c2', 'Own');
    open(CatalogsListPage);
    const row = await rowOf('catalog', 'Cat');
    await userEvent.setup().click(menuOf(row));
    const link = within(row).getByRole('link', { name: /SdT-Viewer/ });
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('href', viewerHref('control_layer/Cat++.json'));
    const own = await rowOf('catalog', 'Own');
    await userEvent.setup().click(menuOf(own));
    expect(within(own).queryByRole('link', { name: /SdT-Viewer/ })).toBeNull();
  });

  it('bulk actions leave out selected rows that the run filter hides', async () => {
    const { seed, storedPlan } = await import('./assessmentFixtures');
    const { good, other } = await seed();
    await storedPlan('Run A', good.uuid);
    await storedPlan('Run B', other.uuid);
    vi.spyOn(globalThis, 'confirm').mockReturnValue(true);
    const user = userEvent.setup();
    open(AssessmentPlansListPage);
    await waitFor(() => expect(screen.getAllByTestId('ap-item')).toHaveLength(2));
    await user.click(screen.getByTestId('ap-select-all'));
    await user.selectOptions(screen.getByTestId('ap-run-filter'), 'Run A');
    expect(screen.getByTestId('ap-selected-count')).toHaveTextContent('1 selected');
    await user.click(screen.getByTestId('ap-delete-selected'));
    await waitFor(async () => expect(await ArtifactRepository.forType('assessmentPlan').getAll()).toHaveLength(1));
  });

  it('POA&Ms and results of one SSP only; bulk actions and run actions keep to it; an unknown SSP shows all', async () => {
    const { seed, storedPlan } = await import('./assessmentFixtures');
    const { createAssessmentResults, withResultRow } = await import('@/data/assessmentResultsGeneration');
    const { createPoam } = await import('@/data/poamGeneration');
    const { good, other } = await seed();
    const poamRepo = ArtifactRepository.forType('planOfActionAndMilestones');
    let ofOther: unknown;
    for (const s of [good, other]) {
      const results = withResultRow(createAssessmentResults({ plan: await storedPlan('Run A', s.uuid), title: `Results ${s.metadata.title}` }), 'K1', {
        state: 'not-satisfied', evidence: '', evidenceHref: '', date: '2026-12-01', title: 'K1',
      });
      ofOther = await ArtifactRepository.forType('assessmentResults').create({ uuid: results.uuid, type: 'assessmentResults', origin: 'user', artifact: results });
    }
    const user = userEvent.setup();
    const openFor = (Page: ComponentType, path: string, ssp: string) =>
      render(
        <MemoryRouter initialEntries={[`${path}?ssp=${ssp}`]}>
          <Page />
        </MemoryRouter>,
      );
    const results = openFor(AssessmentResultsListPage, '/assessment-results', good.uuid);
    expect(await screen.findByRole('link', { name: 'Results Web 1' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Results Mail' })).toBeNull();
    await user.selectOptions(screen.getByTestId('ar-run-filter'), 'Run A');
    await user.click(screen.getByTestId('ar-run-create-poams'));
    await waitFor(async () => expect(await poamRepo.getAll()).toHaveLength(1));
    results.unmount();
    const { poam } = createPoam({ results: ofOther as never, sspUuid: other.uuid, sspTitle: other.metadata.title, title: 'Other', factsOf: () => undefined });
    await poamRepo.create({ uuid: poam.uuid, type: 'planOfActionAndMilestones', origin: 'user', artifact: poam });

    const poams = openFor(PoamsListPage, '/poams', good.uuid);
    await waitFor(() => expect(screen.getByTestId('list-filter')).toHaveTextContent('Web 1'));
    await waitFor(() => expect(screen.getAllByTestId('poam-item')).toHaveLength(1));
    await user.click(screen.getByTestId('poam-select-all'));
    expect(screen.getByTestId('poam-selected-count')).toHaveTextContent('1 selected');
    await user.click(screen.getByRole('link', { name: 'Show all' }));
    await waitFor(() => expect(screen.getAllByTestId('poam-item')).toHaveLength(2));
    expect(screen.queryByTestId('list-filter')).toBeNull();
    poams.unmount();

    openFor(PoamsListPage, '/poams', 'nobody');
    await waitFor(() => expect(screen.getAllByTestId('poam-item')).toHaveLength(2));
  });

  it('says so when the SSP has none', async () => {
    const { seed } = await import('./assessmentFixtures');
    const { good } = await seed();
    await store('planOfActionAndMilestones', 'p1', 'Foreign');
    render(
      <MemoryRouter initialEntries={[`/poams?ssp=${good.uuid}`]}>
        <PoamsListPage />
      </MemoryRouter>,
    );
    expect(await screen.findByTestId('poam-filter-none')).toBeInTheDocument();
    expect(screen.queryByTestId('poam-item')).toBeNull();
  });

  it('a change of one row draws only that row again; dates share one formatter', async () => {
    for (const i of [1, 2, 3, 4]) await store('profile', `p${i}`, `Profile ${i}`);
    const formatter = vi.spyOn(Intl, 'DateTimeFormat');
    const row = vi.fn(() => ({}));
    render(
      <MemoryRouter>
        <ArtifactListPage useStore={useProfilesStore} type="profile" name="profile" path="profiles" heading="H" empty="E" row={row} />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getAllByTestId('profile-item')).toHaveLength(4));
    await new Promise((r) => setTimeout(r, 300)); // compliance results arrive
    row.mockClear();
    await userEvent.setup().click(screen.getAllByTestId('profile-select-item')[1]!);
    expect(row).toHaveBeenCalledTimes(1);
    expect(formatter.mock.calls.length).toBeLessThanOrEqual(1);
  });

  it('500 rows appear in less than 5 seconds, also here without a browser', async () => {
    for (let i = 0; i < 500; i++) await store('profile', `p${i}`, `Profile ${i}`);
    const start = performance.now();
    open(ProfilesListPage);
    await waitFor(() => expect(screen.getAllByTestId('profile-item')).toHaveLength(500), { timeout: 8000 });
    expect(performance.now() - start).toBeLessThan(5000);
  }, 20_000);
});
