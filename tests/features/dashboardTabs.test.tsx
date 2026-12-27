/**
 * The tabs of the dashboard (ADR-0115): what waits for the management, the risks in the matrix and where each figure leads, details when one
 * points at something or reaches it by keyboard, everything as a table too, more than eight systems behind a button.
 * Decision IDs: ADR-0001, ADR-0115, ADR-0114. Covers TEST-DASH-13.
 */
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { IDBFactory } from 'fake-indexeddb';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ArtifactRepository } from '@/data/artifactRepository';
import { _resetDbForTests, getDb } from '@/data/db';
import { loadExampleDocuments, storeExampleDocuments } from '@/data/exampleDocuments';
import { addProcessData } from '@/data/processStore';
import { loadExampleProcesses } from '@/features/assets/exampleWorkspace';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { RiskRegisterPage } from '@/features/risks/RiskRegisterPage';
import { methodOf, withMethod } from '@/models/riskMethod';
import type { SystemSecurityPlan } from '@/models/ssp';

vi.mock('@/data/threatCatalogLoader', () => ({ loadThreatCatalog: vi.fn(async () => ({ fromCache: false, rows: [] })) }));

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});
const open = (address: string) =>
  render(
    <MemoryRouter initialEntries={[address]}>
      <Routes>
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/risks" element={<RiskRegisterPage />} />
      </Routes>
    </MemoryRouter>,
  );
const example = () =>
  act(async () => {
    await storeExampleDocuments(await loadExampleDocuments(), 'merge');
    await addProcessData(await loadExampleProcesses());
  });
const figure = (id: string) => screen.getByTestId(`figure-${id}`);

describe('Tabs of the dashboard (TEST-DASH-13)', () => {
  it('five of them; the first has the ring and what waits for the management, with the way there', async () => {
    await example();
    open('/dashboard');
    expect((await screen.findAllByRole('tab')).map((tab) => tab.textContent)).toEqual(['Overview', 'Risks 33 wait for a decision', 'Implementation', 'Assessments', 'Standards']);
    expect(screen.getByTestId('ring')).toBeInTheDocument();
    const waiting = within(screen.getByTestId('dashboard-waiting')).getAllByRole('link');
    expect(waiting.map((a) => [a.getAttribute('href'), a.textContent])).toEqual([
      ['/risks?step=decide', expect.stringMatching(/^3Approve risks.*1 above your limit/)],
      ['/processes', expect.stringMatching(/^1Approve protection need/)],
    ]);
  });

  it('nothing to decide is said, and an empty workspace says how to begin', async () => {
    open('/dashboard');
    expect(await screen.findByTestId('dashboard-waiting-none')).toBeInTheDocument();
    expect(screen.getByTestId('dashboard-empty')).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('tab-risks'));
    expect(await screen.findByTestId('dashboard-risks-empty')).toBeInTheDocument();
  });
});

describe('Risks (TEST-DASH-13)', () => {
  beforeEach(example);

  it('four figures that lead to the register, with the names when one points at them', async () => {
    open('/dashboard?tab=risks');
    expect(await screen.findByTestId('figure-risks')).toHaveTextContent('Risks7of these not rated yet: 1');
    expect(figure('above')).toHaveTextContent('Above your limit1');
    expect(figure('above')).toHaveAttribute('data-alarm', 'true');
    expect(figure('decide')).toHaveTextContent('Wait for approval3');
    expect(figure('missing')).toHaveTextContent('Analysis missing2');
    expect([figure('risks'), figure('above'), figure('decide'), figure('missing')].map((a) => a.getAttribute('href'))).toEqual(['/risks', '/risks?above=1', '/risks?step=decide', '/risks?tab=missing']);
    expect(screen.queryByRole('tooltip')).toBeNull();
    await userEvent.hover(figure('above'));
    expect(screen.getByRole('tooltip')).toHaveTextContent('Falsche Steuerdaten beschädigen AnlagenYour limit: mittel');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('the matrix counts the risks of today, then those after the measures; a field opens them in the register', async () => {
    open('/dashboard?tab=risks');
    const matrix = await screen.findByTestId('dashboard-matrix');
    const count = () => within(matrix).getAllByRole('link').reduce((n, a) => n + Number(/^\d+/.exec(a.textContent!)![0]), 0);
    expect(count()).toBe(6); // six are rated, among them that of a control
    expect(screen.getByTestId('matrix-existential-frequent')).toHaveAccessibleName('1 × sehr hoch: existenzbedrohend, häufig');
    await userEvent.click(screen.getByTestId('matrix-when-after'));
    expect(screen.queryByTestId('matrix-existential-frequent')).toBeNull();
    expect(count()).toBe(6); // six are rated, among them that of a control
    const field = screen.getByTestId('matrix-limited-rare');
    expect(field).toHaveTextContent('2');
    act(() => field.focus());
    expect(screen.getByRole('tooltip')).toHaveTextContent('Feuer in der Fertigung');
    await userEvent.click(field);
    expect(await screen.findAllByTestId('register-row')).toHaveLength(2);
    expect(screen.getByTestId('register-from-dashboard')).toHaveTextContent('after the measures: begrenzt, selten');
    await userEvent.click(screen.getByTestId('register-filter-clear'));
    expect(screen.getAllByTestId('register-row').length).toBeGreaterThan(5);
  });

  it('its colours follow the matrix of the institution', async () => {
    const repo = ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');
    const isms = (await repo.getAll()).find((s) => methodOf(s.artifact))!;
    const method = methodOf(isms.artifact)!;
    await repo.update(isms.uuid, withMethod(isms.artifact, { ...method, matrix: { ...method.matrix, existential: ['very-high', 'very-high', 'very-high', 'very-high'] } }));
    open('/dashboard?tab=risks');
    expect((await screen.findByTestId('matrix-existential-rare')).closest('td')).toHaveAttribute('data-level', 'very-high');
  });

  it('names the highest risks first, with what remains', async () => {
    open('/dashboard?tab=risks');
    const highest = await screen.findAllByTestId('highest-risk');
    expect(highest).toHaveLength(4);
    expect(highest[0]).toHaveTextContent(/Schadprogramme legen die IT lahm.*sehr hoch.*→.*mittel/);
    expect(highest[1]).toHaveTextContent(/Falsche Steuerdaten.*hoch.*→.*hoch/);
  });

  it('without a method there is no limit, and TALOS says what is missing', async () => {
    const repo = ArtifactRepository.forType<{ systemCharacteristics?: { props?: { name: string }[] } }>('systemSecurityPlan');
    for (const { uuid, artifact } of await repo.getAll()) await repo.update(uuid, { ...artifact, systemCharacteristics: { ...artifact.systemCharacteristics, props: artifact.systemCharacteristics?.props?.filter((p) => p.name === 'bootstrap-source') } });
    open('/dashboard?tab=risks');
    expect(await screen.findByTestId('figure-above')).toHaveTextContent('Above your limit–your method is still missing');
    expect(figure('above')).toHaveAttribute('href', '/risks?tab=method');
  });
});

describe('Assessments (TEST-DASH-13)', () => {
  it('systems with failures come first, then those nobody has looked at', async () => {
    await example();
    open('/dashboard?tab=assessments');
    const names = (await screen.findAllByTestId('dash-row')).map((r) => r.querySelector('.dash-row-name')!.textContent);
    expect(names).toEqual(['Mitarbeitende (alle Standorte)', 'Domänen-Controller', 'Finanzbuchhaltung', 'Internes Netz', 'ISMS', 'Serverraum Bad Godesberg']);
  });
});

describe('Systems (TEST-DASH-13)', () => {
  const seed = async (n: number) => {
    for (let i = 0; i < n; i++) {
      const uuid = `s${i}`;
      const implementedRequirements = Array.from({ length: 10 }, (_, c) => ({ uuid: `r${c}`, controlId: `C${c}`, byComponents: [{ uuid: 'b', componentUuid: 'c', description: 'x', implementationStatus: { state: c < i ? 'implemented' : 'planned' } }] }));
      await ArtifactRepository.forType('systemSecurityPlan').create({ uuid, type: 'systemSecurityPlan', origin: 'user', artifact: { uuid, metadata: { title: `System ${i}`, version: '1', oscalVersion: '1.2.3' }, controlImplementation: { description: '', implementedRequirements } } });
    }
  };

  it('those that lack most come first; from the ninth on they are behind a button', async () => {
    await act(() => seed(10));
    open('/dashboard?tab=implementation');
    const rows = await screen.findAllByTestId('dash-row');
    expect(rows).toHaveLength(8);
    expect(rows[0]).toHaveAccessibleName('System 0: 0 %, 10 still to do');
    expect(rows[1]).toHaveAccessibleName('System 1: 10 %, 1 implemented, 9 still to do');
    expect(rows[0]).toHaveAttribute('href', '/ssps/s0?tab=control-implementation');
    await userEvent.click(screen.getByTestId('dashboard-control-bars-all'));
    expect(screen.getAllByTestId('dash-row')).toHaveLength(10);
  });

  it('a row tells its numbers when one points at it; the table has them all', async () => {
    await act(() => seed(2));
    open('/dashboard?tab=implementation');
    await userEvent.hover((await screen.findAllByTestId('dash-row'))[1]!);
    expect(screen.getByRole('tooltip')).toHaveTextContent(/System 1.*1 implemented.*9 still to do/);
    await userEvent.click(screen.getByTestId('dashboard-control-by-ssp-toggle'));
    expect(screen.getByTestId('dashboard-control-table')).toBeInTheDocument();
    expect(screen.queryByTestId('dash-row')).toBeNull();
  });

  it('the threats are read only when somebody asks for them', async () => {
    const { loadThreatCatalog } = await import('@/data/threatCatalogLoader');
    vi.mocked(loadThreatCatalog).mockClear();
    await act(() => seed(1));
    open('/dashboard?tab=implementation');
    await userEvent.click(await screen.findByTestId('dashboard-view-threats'));
    await waitFor(() => expect(screen.getByTestId('dashboard-threats')).toHaveTextContent('Threats Addressed'));
    expect(loadThreatCatalog).toHaveBeenCalledTimes(1);
  });

  it('processes that cannot be read do not keep the rest away', async () => {
    await act(() => seed(1));
    const db = await getDb();
    const getAll = vi.spyOn(db, 'getAll').mockImplementation(async (store: string) => {
      if (store === 'businessProcesses') throw new Error('broken');
      return Object.getPrototypeOf(db).getAll?.call(db, store) ?? [];
    });
    open('/dashboard');
    expect(await screen.findByTestId('dashboard-waiting-none')).toBeInTheDocument();
    getAll.mockRestore();
  });
});
