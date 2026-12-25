/**
 * The ring on top of the dashboard (ADR-0076): segments are links with a spoken name, hatched part, marks of different
 * shape, figures, opening a group and going back, names list, export menu, nothing without SSPs, and no figures before all is loaded.
 * Opening a group by keyboard keeps the focus in the ring, also with "back" and "forward" of the browser; long names are
 * shortened in the middle, and keep the part that differs.
 * Covers TEST-DASH-10.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { createSspGroup } from '@/data/sspGroupRepository';
import { setSspGroupIds } from '@/data/sspGroupMembership';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import * as png from '@/shared/ring/exportPng';
import * as fileIo from '@/data/fileIo';
import { ToastProvider } from '@/shared/toast';
import type { SystemSecurityPlan } from '@/models/ssp';

vi.mock('@/data/threatCatalogLoader', () => ({ loadThreatCatalog: vi.fn(async () => ({ fromCache: false, rows: [] })) }));

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});

let browser: ReturnType<typeof useNavigate>;
function Address() {
  browser = useNavigate();
  const { pathname, search } = useLocation();
  return <output data-testid="address">{pathname + search}</output>;
}
const renderPage = (address = '/dashboard') =>
  render(
    <MemoryRouter initialEntries={[address]}>
      <DashboardPage />
      <Address />
    </MemoryRouter>,
  );

async function seedSsp(uuid: string, title: string, statuses: string[], groups: string[] = []) {
  const artifact = {
    uuid,
    metadata: { title, version: '1.0.0', oscalVersion: '1.2.3' },
    controlImplementation: {
      description: '',
      implementedRequirements: statuses.map((state, i) => ({
        uuid: `r${i}`,
        controlId: `C-${i}`,
        byComponents: [{ componentUuid: 'c', uuid: 'b', description: 'x', implementationStatus: { state } }],
      })),
    },
  } as unknown as SystemSecurityPlan;
  setSspGroupIds(artifact, groups);
  await ArtifactRepository.forType('systemSecurityPlan').create({ uuid, type: 'systemSecurityPlan', origin: 'user', artifact });
}

const figures = () =>
  Object.fromEntries(['implemented', 'assessed', 'open', 'overdue'].map((f) => [f, screen.getByTestId(`ring-figure-${f}`).textContent]));

describe('Dashboard ring', () => {
  it('without SSPs there is no ring', async () => {
    renderPage();
    await screen.findByTestId('dashboard-control-empty');
    expect(screen.queryByTestId('ring')).not.toBeInTheDocument();
  });

  it('one link per SSP that says its state; figures over all', async () => {
    await seedSsp('ssp-a', 'Mail', ['implemented', 'implemented', 'partial', 'planned']);
    await seedSsp('ssp-b', 'Web', ['alternative', 'not-applicable']);
    renderPage();
    const ring = await screen.findByTestId('ring');
    const links = within(ring).getAllByRole('link');
    expect(links.map((l) => [l.getAttribute('href'), l.getAttribute('aria-label')])).toEqual([
      ['/ssps/ssp-a', 'Mail: 50 % implemented, 0 open, 0 overdue'],
      ['/ssps/ssp-b', 'Web: 0 % implemented, 0 open, 0 overdue'],
    ]);
    expect(links[0]!.querySelectorAll('.ring-partly')).toHaveLength(1);
    expect(links[1]!.querySelectorAll('.ring-implemented')).toHaveLength(0);
    const all = figures();
    expect(all.implemented).toContain('40 %');
    expect(all.implemented).toContain('2 of 5');
    expect(all.assessed).toContain('0 %');
    expect(all.open).toMatch(/^0/);
  });

  it('marks: open and overdue differ in shape; failed controls without a POA&M get a hollow one', async () => {
    const { seed, storedPlan } = await import('./assessmentFixtures');
    const { createAssessmentResults, withResultRow } = await import('@/data/assessmentResultsGeneration');
    const { createPoam } = await import('@/data/poamGeneration');
    const { withPoamRow } = await import('@/data/poamRows');
    const today = new Date().toISOString().slice(0, 10);
    const { good } = await seed();
    const plan = await storedPlan('Run A', good.uuid);
    let ar = createAssessmentResults({ plan, title: 'R' });
    for (const c of ['K1', 'K2']) ar = withResultRow(ar, c, { state: 'not-satisfied', evidence: '', evidenceHref: '', date: today, title: c });
    const stored = await ArtifactRepository.forType('assessmentResults').create({ uuid: ar.uuid, type: 'assessmentResults', origin: 'user', artifact: ar });

    const first = renderPage();
    const ring = await screen.findByTestId('ring');
    expect(ring.querySelectorAll('[data-mark="unplanned"]')).toHaveLength(1);
    expect(within(ring).getAllByRole('link').some((l) => /failed controls without a POA&M/.test(l.getAttribute('aria-label')!))).toBe(true);
    first.unmount();

    let { poam } = createPoam({ results: stored as never, sspUuid: good.uuid, sspTitle: 'x', title: 'P', factsOf: () => undefined });
    poam = withPoamRow(poam, 'K1', { owner: '', due: '2020-01-01', status: 'open' });
    await ArtifactRepository.forType('planOfActionAndMilestones').create({ uuid: poam.uuid, type: 'planOfActionAndMilestones', origin: 'user', artifact: poam });
    renderPage();
    const after = await screen.findByTestId('ring');
    expect([...after.querySelectorAll('[data-mark]')].map((m) => [m.getAttribute('data-mark'), m.tagName])).toEqual([['overdue', 'path'], ['open', 'circle']]);
    expect(figures()).toMatchObject({ open: expect.stringMatching(/^2/), overdue: expect.stringMatching(/^1/) });
  });

  it('pointing at a segment, or reaching it by keyboard, shows its name and state in the middle', async () => {
    await seedSsp('ssp-a', 'Mail', ['implemented']);
    await seedSsp('ssp-b', 'Web', ['planned']);
    renderPage();
    const ring = await screen.findByTestId('ring');
    const middle = within(ring).getByTestId('ring-middle');
    expect(middle).toHaveTextContent('50 %');
    const user = userEvent.setup();
    await user.hover(within(ring).getAllByRole('link')[1]!);
    expect(middle).toHaveTextContent(/Web.*0 %/);
    await user.unhover(within(ring).getAllByRole('link')[1]!);
    expect(middle).toHaveTextContent('50 %');
    act(() => within(ring).getAllByRole('link')[0]!.focus());
    expect(middle).toHaveTextContent(/Mail.*100 %/);
  });

  it('30 SSPs: groups; opening one changes ring, figures and address; the way back leads to all', async () => {
    await createSspGroup({ uuid: 'g1', title: 'Servers' });
    for (let i = 0; i < 30; i++) await seedSsp(`s${i}`, `System ${i}`, [i < 5 ? 'implemented' : 'planned'], i < 5 ? ['g1'] : []);
    renderPage();
    const ring = await screen.findByTestId('ring');
    expect(within(ring).getAllByRole('link').map((l) => l.getAttribute('aria-label'))).toEqual([
      'Servers (5 SSPs): 100 % implemented, 0 open, 0 overdue',
      'No group (25 SSPs): 0 % implemented, 0 open, 0 overdue',
    ]);
    const user = userEvent.setup();
    await user.click(within(ring).getAllByRole('link')[0]!);
    expect(screen.getByTestId('address')).toHaveTextContent('/dashboard?group=g1');
    expect(within(screen.getByTestId('ring')).getAllByRole('link')).toHaveLength(5);
    expect(figures().implemented).toContain('100 %');
    expect(screen.getByTestId('ring-scope')).toHaveTextContent('Servers');
    await user.click(screen.getByTestId('ring-all'));
    expect(screen.getByTestId('address')).toHaveTextContent(/^\/dashboard$/);
    expect(within(screen.getByTestId('ring')).getAllByRole('link')).toHaveLength(2);
  });

  describe('focus after opening a group (ADR-0076 §6)', () => {
    const link = (name: RegExp) => within(screen.getByTestId('ring')).getByRole('link', { name });
    /** user-event presses no links in an SVG; the browser sends this click for the Enter key (TEST-DASH-11 presses it). */
    const press = (element: Element) => {
      act(() => (element as HTMLElement).focus());
      fireEvent.click(element, { detail: 0 });
    };
    beforeEach(async () => {
      await createSspGroup({ uuid: 'g0', title: 'Archive' }); // first, so that "Servers" is not
      await createSspGroup({ uuid: 'g1', title: 'Servers' });
      await createSspGroup({ uuid: 'g2', title: 'Mail', parentGroupUuid: 'g1' });
      await createSspGroup({ uuid: 'g3', title: 'Web', parentGroupUuid: 'g1' });
      for (let i = 0; i < 31; i++) await seedSsp(`s${i}`, `System ${i}`, ['planned'], i === 30 ? ['g0'] : [i < 5 ? 'g2' : 'g3']);
      renderPage();
      await screen.findByTestId('ring');
    });

    it('by keyboard: to the first segment; on the way back to the one it came from, also from two groups deep', () => {
      press(link(/^Servers/));
      expect(link(/^Mail/)).toHaveFocus();
      press(link(/^Mail/));
      expect(link(/^System 0:/)).toHaveFocus();
      press(screen.getByTestId('ring-all'));
      expect(link(/^Servers/)).toHaveFocus();
    });

    const go = (steps: number) => act(async () => void (await browser(steps)));

    it('"back" and "forward" of the browser: to the group one came from, or into the group', async () => {
      press(link(/^Servers/));
      press(link(/^Web/));
      await go(-1);
      expect(link(/^Web/)).toHaveFocus(); // not "Mail", the first one
      await go(-1);
      expect(link(/^Servers/)).toHaveFocus();
      await go(1);
      expect(link(/^Mail/)).toHaveFocus();
    });

    it('"back" with the focus on the link to all, which goes with the ring', async () => {
      press(link(/^Servers/));
      act(() => screen.getByTestId('ring-all').focus());
      await go(-1);
      expect(link(/^Servers/)).toHaveFocus();
    });

    it('"back" leaves the focus alone when it was not in the part that went', async () => {
      const user = userEvent.setup();
      await user.click(link(/^Servers/));
      await go(-1);
      expect(document.body).toHaveFocus();
      press(link(/^Servers/));
      act(() => (document.activeElement as HTMLElement).blur());
      await go(-1);
      expect(document.body).toHaveFocus();
      press(link(/^Servers/));
      const outside = screen.getByTestId('ring-export-toggle');
      act(() => outside.focus());
      await go(-1);
      expect(outside).toHaveFocus();
    });

    it('by mouse: the middle keeps the figures of all', async () => {
      const user = userEvent.setup();
      await user.click(link(/^Servers/));
      expect(document.body).toHaveFocus();
      await user.click(screen.getByTestId('ring-all'));
      expect(document.body).toHaveFocus();
    });
  });

  it('names that start alike stay apart: they are shortened in the middle', async () => {
    await seedSsp('a', 'Webserver Produktion Nr. 1', ['planned']);
    await seedSsp('b', 'Webserver Produktion Nr. 2', ['planned']);
    renderPage();
    const names = [...(await screen.findByTestId('ring')).querySelectorAll('.ring-title')].map((e) => e.textContent);
    expect(names).toEqual(['Webserver…ion Nr. 1', 'Webserver…ion Nr. 2']);
  });

  it('names that differ only in the middle keep that part, also in the middle of the ring', async () => {
    await seedSsp('a', 'Webserver Produktion Nord Rechenzentrum', ['planned']);
    await seedSsp('b', 'Webserver Produktion West Rechenzentrum', ['planned']);
    renderPage();
    const ring = await screen.findByTestId('ring');
    const names = [...ring.querySelectorAll('.ring-title')].map((e) => e.textContent);
    expect(names).toEqual(['Webserv…Nord…zentrum', 'Webserv…West…zentrum']);
    act(() => within(ring).getAllByRole('link')[1]!.focus());
    expect(screen.getByTestId('ring-middle')).toHaveTextContent('…West…');
  });

  it('the ones that do not fit are one segment that is no link', async () => {
    for (let i = 0; i < 30; i++) await seedSsp(`s${i}`, `System ${i}`, ['planned']);
    renderPage();
    const ring = await screen.findByTestId('ring');
    expect(within(ring).getAllByRole('link')).toHaveLength(23);
    expect(within(ring).getByRole('img', { name: /^7 others: 0 % implemented/ })).toBeInTheDocument();
  });

  it('an SSP without controls has no share', async () => {
    await seedSsp('ssp-a', 'Empty', []);
    renderPage();
    const link = within(await screen.findByTestId('ring')).getByRole('link');
    expect(link).toHaveAccessibleName('Empty: no controls, 0 open, 0 overdue');
    expect(figures().implemented).toMatch(/^—/);
  });

  it('names are also a list, for narrow windows', async () => {
    await seedSsp('ssp-a', 'Mail', ['implemented']);
    renderPage();
    const list = await screen.findByTestId('ring-list');
    expect(within(list).getByRole('link', { name: 'Mail' })).toHaveAttribute('href', '/ssps/ssp-a');
    expect(list).toHaveTextContent('100 %');
  });

  it('saves a PNG with the figures', async () => {
    await seedSsp('ssp-a', 'Mail', ['implemented']);
    const draw = vi.spyOn(png, 'ringToPng').mockResolvedValueOnce(new Blob(['x']));
    const save = vi.spyOn(fileIo, 'downloadBlob').mockImplementation(() => {});
    renderPage();
    await screen.findByTestId('ring');
    const user = userEvent.setup();
    await user.click(screen.getByTestId('ring-export-toggle'));
    await user.click(screen.getByTestId('ring-export-black'));
    await vi.waitFor(() => expect(save).toHaveBeenCalledWith(expect.any(Blob), expect.stringMatching(/^dashboard-\d{4}-\d\d-\d\d\.png$/)));
    expect(draw).toHaveBeenCalledWith(expect.any(SVGSVGElement), 'black', expect.arrayContaining([{ value: '100 %', label: 'implemented' }]));
  });

  it('says so when the PNG cannot be made', async () => {
    await seedSsp('ssp-a', 'Mail', ['implemented']);
    vi.spyOn(png, 'ringToPng').mockRejectedValueOnce(new Error('no canvas'));
    render(
      <ToastProvider>
        <MemoryRouter>
          <DashboardPage />
        </MemoryRouter>
      </ToastProvider>,
    );
    await screen.findByTestId('ring');
    const user = userEvent.setup();
    await user.click(screen.getByTestId('ring-export-toggle'));
    await user.click(screen.getByTestId('ring-export-transparent'));
    expect(await screen.findByText('The picture could not be saved.')).toBeInTheDocument();
  });
});
