/**
 * Pages of ADR-0108: the result of a bootstrap run records why categories do not apply; the SSP of the ISMS shows, changes and takes back.
 * Decision IDs: ADR-0001, ADR-0108, ADR-0102, ADR-0106. Covers TEST-CATDEC-02.
 */
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ArtifactRepository } from '@/data/artifactRepository';
import { _resetDbForTests } from '@/data/db';
import type { UncoveredCategory } from '@/data/targetObjectHierarchy';
import { BootstrapResult, type BootstrapRun } from '@/features/bootstrap/BootstrapResult';
import { ISMS_CORRELATION_KEY, withBootstrapSource } from '@/features/bootstrap/bootstrapProvenance';
import { SspDetailPage } from '@/features/ssps/SspDetailPage';
import type { Catalog } from '@/models/catalog';
import { categoryDecisions, withCategoryDecision } from '@/models/categoryDecisions';
import type { Control } from '@/models/control';
import type { SystemSecurityPlan } from '@/models/ssp';
import { DATA_CATEGORY, INFORMATION_CATEGORY } from '@/models/targetObjectCategory';
import { seed } from './assessmentFixtures';

const OUT = '5f59b23c-8d18-4d5f-ad96-c02ffad10001';
const CLOUD = '04d5e0fa-7b1a-48d5-b87c-1ee0060a0002';
const DNS = 'f88fd07b-f918-45b5-80a5-59fcea430003';
const control = (id: string, category: string): Control => ({ id, title: `Title ${id}`, props: [{ name: 'target_object_categories', value: category }] });
const uncovered: UncoveredCategory[] = [
  { uuid: OUT, title: 'Outsourcing', ancestors: [], controls: [control('O1', 'Outsourcing'), control('O2', 'Outsourcing')] },
  { uuid: CLOUD, title: 'Cloud-Dienste', ancestors: [OUT], controls: [control('O3', 'Cloud-Dienste')] },
  { uuid: DNS, title: 'DNS-Server', ancestors: [], controls: [control('N1', 'DNS-Server')] },
];
const result = { created: 1, updated: 0, profilesCreated: 0, profilesUpdated: 0, groupsCreated: 0, keptControls: 0, keptResponsibilities: 0 };
const run = (more: Partial<BootstrapRun> = {}): BootstrapRun => ({ result, warnings: [], uncovered, covered: [], ...more });
const showResult = (of: BootstrapRun) => render(<MemoryRouter><BootstrapResult run={of} open onClose={vi.fn()} /></MemoryRouter>);

const ssps = () => ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');
let isms = '';
const decisions = async () => categoryDecisions((await ssps().get(isms))!.artifact.systemCharacteristics.props);

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  await act(async () => {
    const { good } = await seed();
    isms = good.uuid;
    good.systemCharacteristics.props = withBootstrapSource(undefined, ISMS_CORRELATION_KEY);
    await ssps().update(isms, good);
  });
});

const box = (title: string) => screen.getByRole<HTMLInputElement>('checkbox', { name: new RegExp(`^${title}`) });

describe('after a run', () => {
  it('records one reason for the chosen categories; what is below one comes along and can be left out', async () => {
    showResult(run());
    const user = userEvent.setup();
    expect(await screen.findByRole('heading', { name: 'Categories without assets (3)' })).toBeInTheDocument();
    const save = screen.getByTestId('category-save');
    expect(save).toBeDisabled();
    await user.click(box('Outsourcing'));
    expect([box('Outsourcing').checked, box('Cloud-Dienste').checked, box('DNS-Server').checked]).toEqual([true, true, false]);
    expect(save).toBeDisabled();
    await user.type(screen.getByTestId('category-reason'), 'We run everything ourselves.');
    await user.click(box('Cloud-Dienste'));
    expect(box('Outsourcing').checked).toBe(true);
    await user.click(box('DNS-Server'));
    await user.click(save);
    expect(await screen.findByRole('heading', { name: 'Categories without assets (1)' })).toBeInTheDocument();
    const day = new Date().toISOString().slice(0, 10);
    expect(await decisions()).toEqual([
      { uuid: OUT, title: 'Outsourcing', reason: 'We run everything ourselves.', day },
      { uuid: DNS, title: 'DNS-Server', reason: 'We run everything ourselves.', day },
    ]);
    const decided = screen.getByTestId('category-decided');
    expect(decided).toHaveTextContent('Does not apply (2)');
    expect(decided).toHaveTextContent('We run everything ourselves.');
    expect(decided).toHaveTextContent('O1 Title O1');
    expect(screen.getByTestId<HTMLTextAreaElement>('category-reason').value).toBe('');
  });

  it('knows what was decided before, and names a decision that no longer counts', async () => {
    await act(async () => {
      const { artifact } = (await ssps().get(isms))!;
      for (const [uuid, title] of [[OUT, 'Outsourcing'], [DNS, 'DNS-Server']] as const) artifact.systemCharacteristics.props = withCategoryDecision(artifact.systemCharacteristics.props, { uuid, title, reason: 'None.', day: '2026-12-01' });
      await ssps().update(isms, artifact);
    });
    showResult(run({ uncovered: uncovered.slice(0, 2), covered: [DNS] }));
    expect(await screen.findByRole('heading', { name: 'Categories without assets (1)' })).toBeInTheDocument();
    expect(screen.getByTestId('category-outdated')).toHaveTextContent('DNS-Server');
    await userEvent.setup().click(within(screen.getByTestId('category-outdated')).getByRole('button', { name: /DNS-Server/ }));
    await waitFor(() => expect(screen.queryByTestId('category-outdated')).not.toBeInTheDocument());
    expect((await decisions()).map((d) => d.title)).toEqual(['Outsourcing']);
  });

  it('asks for information types instead of offering that information does not apply', async () => {
    showResult(run({ uncovered: [{ uuid: DATA_CATEGORY, title: 'Daten', ancestors: [INFORMATION_CATEGORY], controls: [control('D1', 'Daten')] }] }));
    const note = await screen.findByTestId('category-information');
    expect(note).toHaveTextContent('Daten (1)');
    expect(within(note).getByRole('link')).toHaveAttribute('href', '/assets');
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByTestId('category-save')).not.toBeInTheDocument();
  });

  it('without an SSP of the ISMS there is no place for a decision, and it says so', async () => {
    await act(async () => ssps().delete(isms));
    showResult(run());
    expect(await screen.findByTestId('category-no-isms')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.getByTestId('bootstrap-uncovered')).toHaveTextContent('Outsourcing');
  });
});

describe('on the page of the SSP', () => {
  const open = async () => {
    await act(async () => {
      const catalogs = ArtifactRepository.forType<Catalog>('catalog');
      const [stored] = await catalogs.getAll();
      await catalogs.update(stored!.uuid, { ...stored!.artifact, controls: [...(stored!.artifact.controls ?? []), control('O1', 'Outsourcing'), control('O9', 'Outsourcing, IT-Systeme')] });
      const { artifact } = (await ssps().get(isms))!;
      artifact.systemCharacteristics.props = withCategoryDecision(artifact.systemCharacteristics.props, { uuid: OUT, title: 'Outsourcing', reason: 'None.', day: '2026-12-01' });
      await ssps().update(isms, artifact);
    });
    render(<MemoryRouter initialEntries={[`/ssps/${isms}?tab=characteristics`]}><Routes><Route path="/ssps/:uuid" element={<SspDetailPage />} /></Routes></MemoryRouter>);
    return screen.findByTestId('ssp-category-decisions');
  };

  it('shows reason, day and the controls the reason stands for', async () => {
    const section = await open();
    expect(section).toHaveTextContent('Outsourcing');
    expect(section).toHaveTextContent('None.');
    expect(section).toHaveTextContent('2026-12-01');
    await waitFor(() => expect(section).toHaveTextContent('O1 Title O1'));
    expect(section).not.toHaveTextContent('O9');
  });

  it('changes the reason, with a new day', async () => {
    const user = userEvent.setup();
    const section = await open();
    await user.click(within(section).getByRole('button', { name: /Change the reason.*Outsourcing/ }));
    const reason = screen.getByTestId('category-reason');
    expect(reason).toHaveValue('None.');
    await user.clear(reason);
    expect(screen.getByTestId('decision-confirm')).toBeDisabled();
    await user.type(reason, 'Ended in May.');
    await user.click(screen.getByTestId('decision-confirm'));
    await waitFor(() => expect(screen.getByTestId('ssp-category-decisions')).toHaveTextContent('Ended in May.'));
    expect(await decisions()).toEqual([{ uuid: OUT, title: 'Outsourcing', reason: 'Ended in May.', day: new Date().toISOString().slice(0, 10) }]);
  });

  it('takes it back', async () => {
    const section = await open();
    await userEvent.setup().click(within(section).getByRole('button', { name: /Take back.*Outsourcing/ }));
    await waitFor(() => expect(screen.queryByTestId('ssp-category-decisions')).not.toBeInTheDocument());
    expect(await decisions()).toEqual([]);
  });
});
