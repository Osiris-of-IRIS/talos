/**
 * Pages of "answer once" and of the check after the bootstrap (ADR-0102), and of evidence (ADR-0058 §2a, §2b): the SSP editor offers what
 * component-definitions describe and fills what is selected; "Apply to…" says what it adds; the bootstrap names categories without
 * assets; results show the method used, the tool, and who assesses their own work. Decision IDs: ADR-0001, ADR-0102, ADR-0058, ADR-0040.
 * Covers TEST-FILL-02.
 */
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ArtifactRepository } from '@/data/artifactRepository';
import { createAssessmentResults, resultRowsOf, withResultRow } from '@/data/assessmentResultsGeneration';
import { _resetComplianceForTests } from '@/data/complianceCheck';
import { _resetDbForTests } from '@/data/db';
import { changePlace } from '@/data/responsiblePlaces';
import { AssessmentResultsEditorPage } from '@/features/assessmentResults/AssessmentResultsEditorPage';
import { UncoveredCategories } from '@/features/bootstrap/UncoveredCategories';
import { ApplyToControl } from '@/features/ssps/ApplyToControl';
import { withComponentFromDefinition } from '@/features/ssps/componentImport';
import { SspEditorPage } from '@/features/ssps/SspEditorPage';
import type { AssessmentResults } from '@/models/assessmentResults';
import type { ComponentDefinition } from '@/models/componentDefinition';
import { changeResponsible } from '@/models/responsible';
import type { SystemSecurityPlan } from '@/models/ssp';
import { seed, storedPlan } from './assessmentFixtures';

const ssps = () => ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');
const CD = '99999999-0000-4000-8000-000000000001';

async function definition(lastModified?: string) {
  const artifact: ComponentDefinition = {
    uuid: CD,
    metadata: { title: 'Policies', version: '1', oscalVersion: '1.2.3', ...(lastModified ? { lastModified } : {}) },
    components: [{
      uuid: '99999999-0000-4000-8000-000000000002', type: 'policy', title: 'Password policy', description: 'x',
      controlImplementations: [{ uuid: '99999999-0000-4000-8000-000000000003', source: '#77777777-0000-4000-8000-000000000001', description: 'x', implementedRequirements: ['K1', 'K2'].map((controlId, i) => ({ uuid: `99999999-0000-4000-8000-00000000001${i}`, controlId, description: `How ${controlId}` })) }],
    }],
  };
  return ArtifactRepository.forType<ComponentDefinition>('componentDefinition').create({ uuid: CD, type: 'componentDefinition', origin: 'user', artifact });
}
const show = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/ssps/:uuid/edit" element={<SspEditorPage />} />
        <Route path="/ssps/:uuid" element={<p data-testid="saved" />} />
        <Route path="/assessment-results/:uuid/edit" element={<AssessmentResultsEditorPage />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  _resetComplianceForTests();
});

describe('Answer once (TEST-FILL-02)', () => {
  const prepare = async (lastModified?: string) => {
    let uuid = '';
    await act(async () => {
      const { good } = await seed();
      uuid = good.uuid;
      const record = await definition(lastModified);
      await ssps().update(uuid, withComponentFromDefinition(good, record, record.artifact.components![0]!));
    });
    show(`/ssps/${uuid}/edit?tab=control-implementation`);
    await screen.findByTestId('ssp-control-implementation-editor');
    return uuid;
  };

  it('fills what is selected; the status is open unless one is chosen', async () => {
    const uuid = await prepare('2026-12-20T10:00:00Z');
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('fill-open'));
    const rows = screen.getAllByTestId('fill-proposal');
    expect(rows.map((r) => r.dataset.controlId)).toEqual(['K1', 'K2']);
    expect(rows[0]).toHaveTextContent('How K1');
    expect(screen.getByTestId<HTMLSelectElement>('fill-status').value).toBe('');
    await user.click(within(rows[1]!).getByRole('checkbox'));
    await user.click(screen.getByTestId('fill-confirm'));
    await user.click(screen.getByTestId('save-ssp'));
    await screen.findByTestId('saved');
    const [k1, k2] = (await ssps().get(uuid))!.artifact.controlImplementation.implementedRequirements;
    expect(k1!.byComponents).toEqual([expect.objectContaining({ description: 'How K1' })]);
    expect(k1!.byComponents![0]).not.toHaveProperty('implementationStatus');
    expect(k2!.byComponents ?? []).toEqual([]);
  });

  it('offers nothing from a component-definition that is not OSCAL-compliant', async () => {
    await prepare();
    await waitFor(async () => expect((await ArtifactRepository.forType('componentDefinition').getAll()).length).toBe(1));
    await act(async () => void (await new Promise((r) => setTimeout(r, 100))));
    expect(screen.queryByTestId('fill-open')).not.toBeInTheDocument();
  });

  it('"Apply to…" says what it adds before it does', async () => {
    const side = { status: 'implemented', description: 'new' };
    const change = (title: string, creates?: 'link' | 'component') => ({ title, creates, before: { status: undefined, description: '' }, after: side });
    render(<ApplyToControl scopes={[{ kind: 'group', value: 'g', label: 'Web' }]} onPreview={async () => ({ changes: [change('One', 'component'), change('Two', 'link'), change('Three')], skipped: [] })} onApply={vi.fn()} />);
    await userEvent.setup().click(screen.getByTestId('apply-to-scope-button'));
    const items = await screen.findAllByTestId('apply-to-change');
    expect(items[0]).toHaveTextContent('adds the component');
    expect(items[1]).toHaveTextContent('links the component');
    expect(within(items[2]!).queryByTestId('apply-to-creates')).not.toBeInTheDocument();
  });

  it('names categories without assets with their controls', () => {
    render(<MemoryRouter><UncoveredCategories categories={[{ title: 'Daten', controls: [{ id: 'X', title: 'Löschen', props: [{ name: 'label', value: 'ASST.9' }] }, { id: 'Y', title: 'Sichern' }] }]} /></MemoryRouter>);
    const list = screen.getByTestId('bootstrap-uncovered');
    expect(list).toHaveTextContent('Daten');
    expect(list).toHaveTextContent('ASST.9 Löschen');
    expect(within(list).getByRole('link')).toHaveAttribute('href', '/assets');
  });
});

describe('Evidence on the page of results (TEST-FILL-02)', () => {
  it('records the method used, shows the tool, and names who assesses their own work', async () => {
    const INES = { uuid: 'aaaaaaaa-0000-4000-8000-000000000001', type: 'person' as const, name: 'Ines Okoye' };
    let uuid = '';
    await act(async () => {
      const { good } = await seed();
      const requirement = good.controlImplementation.implementedRequirements[0]!;
      await ssps().update(good.uuid, changePlace('systemSecurityPlan', good, { kind: 'requirement', id: requirement.uuid }, (s) => changeResponsible(s, { id: 'maintainer', title: 'Maintainer' }, [INES], 'roles')));
      const record = { evidence: 'ok', evidenceHref: '', date: '2026-05-01', title: 'K' };
      let ar = createAssessmentResults({ plan: await storedPlan('Run', good.uuid), title: 'R' });
      ar = withResultRow(ar, 'K1', { ...record, state: 'satisfied' });
      ar = withResultRow(ar, 'K2', { ...record, state: 'satisfied', tool: 'openscap 1.4', methods: ['TEST'] });
      ar = changePlace('assessmentResults', ar, { kind: 'assessment' }, (s) => changeResponsible(s, { id: 'assessor', title: 'Assessor' }, [INES], 'parties'));
      await ArtifactRepository.forType<AssessmentResults>('assessmentResults').create({ uuid: ar.uuid, type: 'assessmentResults', origin: 'user', artifact: ar });
      uuid = ar.uuid;
    });
    show(`/assessment-results/${uuid}/edit?tab=results`);
    expect(await screen.findByTestId('ar-conflicts')).toHaveTextContent(/Ines Okoye.*K1/);
    expect(screen.getByTestId('ar-conflicts')).not.toHaveTextContent('K2');
    const [k1, k2] = screen.getAllByTestId('ar-row');
    expect(within(k2!).getByTestId('ar-tool')).toHaveTextContent('openscap 1.4');
    const method = (row: HTMLElement, name: string) => within(row).getByRole<HTMLInputElement>('checkbox', { name });
    expect(method(k2!, 'Test').checked).toBe(true);
    const user = userEvent.setup();
    await user.click(method(k1!, 'Interview'));
    expect(method(k1!, 'Interview').checked).toBe(true);
    await user.click(screen.getByTestId('save-ar'));
    await waitFor(async () => {
      const [stored] = await ArtifactRepository.forType<AssessmentResults>('assessmentResults').getAll();
      expect(resultRowsOf(stored!.artifact).find((r) => r.controlId === 'K1')!.used).toContain('INTERVIEW');
    });
  });
});
