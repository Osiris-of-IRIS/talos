/**
 * Open references on the read pages that had no "Resolve…" (ADR-0064 §2): assessment plans, results,
 * POA&Ms and component-definitions; and the picker in the dialog: search, origin, library import (§3).
 * The assessment editors offer the same and change only the draft (ADR-0067 §2).
 * Covers TEST-REF-10, TEST-REF-11.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor, act, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { AssessmentPlanDetailPage } from '@/features/assessmentPlans/AssessmentPlanDetailPage';
import { AssessmentResultsDetailPage } from '@/features/assessmentResults/AssessmentResultsDetailPage';
import { PoamDetailPage } from '@/features/poams/PoamDetailPage';
import { ComponentDefinitionDetailPage } from '@/features/componentDefinitions/ComponentDefinitionDetailPage';
import { AssessmentPlanEditorPage } from '@/features/assessmentPlans/AssessmentPlanEditorPage';
import { AssessmentResultsEditorPage } from '@/features/assessmentResults/AssessmentResultsEditorPage';
import { PoamEditorPage } from '@/features/poams/PoamEditorPage';
import { ResolveReferenceDialog } from '@/features/shared/references/ResolveReferenceDialog';
import { createAssessmentResults } from '@/data/assessmentResultsGeneration';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { AssessmentResults } from '@/models/assessmentResults';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import type { ComponentDefinition } from '@/models/componentDefinition';
import type { OscalArtifact, OscalArtifactType } from '@/models/oscalBase';
import { seed, storedPlan } from './assessmentFixtures';

// adr_refs: ["ADR-0064", "ADR-0054", "ADR-0057", "ADR-0058", "ADR-0059"]

const RES = 'abababab-5555-4555-8555-555555555555';
const uuid = (n: number) => `99999999-0000-4000-8000-00000000000${n}`;
const md = (title: string) => ({ title, version: '1', oscalVersion: '1.2.3', lastModified: '2020-01-01T00:00:00Z' });

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});
afterEach(() => vi.unstubAllGlobals());

const create = <T extends OscalArtifact>(type: OscalArtifactType, artifact: T) =>
  ArtifactRepository.forType<T>(type).create({ uuid: artifact.uuid, type, origin: 'user', artifact });

function show(path: string, route: string, element: React.ReactElement) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path={route} element={element} />
      </Routes>
    </MemoryRouter>,
  );
}

async function pick(uuidOrPath: string) {
  await userEvent.click(await screen.findByTestId(`resolve-ref-pick-${uuidOrPath}`));
}

describe('open references in the assessment editors', () => {
  const RESOURCES = { resources: [{ uuid: RES, title: 'Unknown document' }] };

  async function resolveInEditor(type: OscalArtifactType, uuid: string, target: string, element: React.ReactElement, save: string) {
    show(`/x/${uuid}/edit`, '/x/:uuid/edit', element);
    await userEvent.click(await screen.findByTestId('open-reference-resolve'));
    await pick(target);
    await waitFor(() => expect(screen.queryByTestId('open-reference')).not.toBeInTheDocument());
    const get = async () => (await ArtifactRepository.forType<OscalArtifact>(type).get(uuid))!.artifact.backMatter!.resources![0]!;
    expect((await get()).documentIds).toBeUndefined(); // only the draft changed
    await userEvent.click(screen.getByTestId(save));
    await waitFor(async () => expect((await get()).documentIds).toHaveLength(1));
  }

  it('assessment plan', async () => {
    const s = await act(() => seed());
    const plan = structuredClone((await storedPlan('Run', s.good.uuid)).artifact);
    plan.importSsp = { href: `#${RES}` };
    plan.backMatter = structuredClone(RESOURCES);
    await ArtifactRepository.forType<AssessmentPlan>('assessmentPlan').update(plan.uuid, plan);
    await resolveInEditor('assessmentPlan', plan.uuid, s.other.uuid, <AssessmentPlanEditorPage />, 'save-ap');
  });

  it('assessment results', async () => {
    const s = await act(() => seed());
    const plan = await storedPlan('Run', s.good.uuid);
    const ar = createAssessmentResults({ plan, title: 'R' });
    ar.importAp = { href: `#${RES}` };
    ar.backMatter = structuredClone(RESOURCES);
    await create('assessmentResults', ar);
    await resolveInEditor('assessmentResults', ar.uuid, plan.uuid, <AssessmentResultsEditorPage />, 'save-ar');
  });

  it('POA&M', async () => {
    const s = await act(() => seed());
    const poam = {
      uuid: uuid(7),
      metadata: md('P'),
      importSsp: { href: `#${RES}` },
      backMatter: structuredClone(RESOURCES),
      poamItems: [{ uuid: uuid(8), title: 'Item', description: 'x' }],
    } as PlanOfActionAndMilestones;
    await create('planOfActionAndMilestones', poam);
    await resolveInEditor('planOfActionAndMilestones', poam.uuid, s.good.uuid, <PoamEditorPage />, 'save-poam');
  });
});

describe('open references on read pages', () => {
  it('an empty reference says that nothing is referenced yet', async () => {
    const poam = { uuid: uuid(6), metadata: md('P'), importSsp: { href: '' }, poamItems: [{ uuid: uuid(5), title: 'I', description: 'x' }] };
    await create('planOfActionAndMilestones', poam as PlanOfActionAndMilestones);
    show(`/p/${poam.uuid}`, '/p/:uuid', <PoamDetailPage />);
    expect(await screen.findByTestId('open-reference')).toHaveTextContent('nothing is referenced yet');
  });

  it('assessment plan: the missing SSP is picked by hand and stays resolved', async () => {
    let plan!: AssessmentPlan;
    let other!: string;
    await act(async () => {
      const s = await seed();
      other = s.other.uuid;
      plan = structuredClone((await storedPlan('Run', s.good.uuid)).artifact);
      plan.metadata.lastModified = '2020-01-01T00:00:00Z';
      plan.importSsp = { href: `#${RES}` };
      plan.backMatter = { resources: [{ uuid: RES, title: 'Unknown system' }] };
      await ArtifactRepository.forType<AssessmentPlan>('assessmentPlan').update(plan.uuid, plan);
    });
    show(`/ap/${plan.uuid}`, '/ap/:uuid', <AssessmentPlanDetailPage />);
    const open = await screen.findByTestId('open-reference');
    expect(open).toHaveTextContent('Unknown system');
    await userEvent.click(within(open).getByTestId('open-reference-resolve'));
    await pick(other);
    await waitFor(() => expect(screen.queryByTestId('open-reference')).not.toBeInTheDocument());
    const stored = (await ArtifactRepository.forType<AssessmentPlan>('assessmentPlan').get(plan.uuid))!.artifact;
    expect(stored.importSsp.href).toBe(`#${RES}`);
    expect(stored.metadata.lastModified).not.toBe(plan.metadata.lastModified);
    await userEvent.click(screen.getByTestId('tab-import-ssp'));
    expect(await screen.findByText(/Mail/)).toBeInTheDocument();
  });

  it('results: a plan with the same title is only a suggestion until confirmed (§5)', async () => {
    let results!: AssessmentResults;
    let planUuid!: string;
    await act(async () => {
      const s = await seed();
      const plan = await storedPlan('Audit', s.good.uuid);
      planUuid = plan.uuid;
      results = createAssessmentResults({ plan, title: 'Results' } as never) as AssessmentResults;
      results.importAp = { href: `#${RES}` };
      results.backMatter = { resources: [{ uuid: RES, title: plan.artifact.metadata.title }] };
      await create('assessmentResults', results);
    });
    show(`/ar/${results.uuid}`, '/ar/:uuid', <AssessmentResultsDetailPage />);
    await userEvent.click(await screen.findByTestId('open-reference-resolve'));
    await userEvent.click(await screen.findByTestId(`resolve-ref-candidate-${planUuid}`));
    await waitFor(() => expect(screen.queryByTestId('open-reference')).not.toBeInTheDocument());
  });

  it('POA&M: lists the SSP and the results it cannot find', async () => {
    const poam = {
      uuid: uuid(1),
      metadata: { ...md('POA&M'), links: [{ rel: 'source', href: '#gone-results' }] },
      importSsp: { href: '#gone-ssp' },
      poamItems: [],
    } as unknown as PlanOfActionAndMilestones;
    await act(async () => {
      await create('planOfActionAndMilestones', poam);
    });
    show(`/poams/${poam.uuid}`, '/poams/:uuid', <PoamDetailPage />);
    await waitFor(() => expect(screen.getAllByTestId('open-reference')).toHaveLength(2));
  });

  it('component-definition: a control source only the BSI library has is imported with one click', async () => {
    const DOC = '870cdae4-9c16-4e96-a357-40b02c02b34c';
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      catalog: { uuid: uuid(7), metadata: { title: 'Kernel', 'last-modified': '2026-12-01T00:00:00Z', version: '1', 'oscal-version': '1.2.3', 'document-ids': [{ identifier: DOC }] } },
    }), { status: 200 })));
    const cd = {
      uuid: uuid(2),
      metadata: md('Netz'),
      components: [{ uuid: uuid(3), type: 'software', title: 'C', description: 'x', controlImplementations: [{ uuid: uuid(4), source: `#${RES}`, description: 'x', implementedRequirements: [] }] }],
      backMatter: { resources: [{ uuid: RES, rlinks: [{ href: 'attachment:BSI-Stand-der-Technik-Kernel-catalog.json' }] }] },
    } as unknown as ComponentDefinition;
    await act(async () => {
      await create('componentDefinition', cd);
    });
    show(`/cd/${cd.uuid}`, '/cd/:uuid', <ComponentDefinitionDetailPage />);
    const open = await screen.findByTestId('open-reference');
    expect(open).toHaveTextContent('BSI Stand der Technik Kernel');
    await userEvent.click(within(open).getByTestId('open-reference-import'));
    await waitFor(() => expect(screen.queryByTestId('open-reference')).not.toBeInTheDocument());
    expect(await ArtifactRepository.forType('catalog').getAll()).toHaveLength(1);
  });
});

it('refuses an uploaded component-definition that imports this one (cycle)', async () => {
  const cd = {
    uuid: uuid(2),
    metadata: { ...md('Mine'), documentIds: [{ identifier: 'doc-mine' }] },
    importComponentDefinitions: [{ href: `#${RES}` }],
    backMatter: { resources: [{ uuid: RES, title: 'Unknown' }] },
  } as unknown as ComponentDefinition;
  await act(async () => {
    await create('componentDefinition', cd);
  });
  show(`/cd/${cd.uuid}`, '/cd/:uuid', <ComponentDefinitionDetailPage />);
  await userEvent.click(await screen.findByTestId('open-reference-resolve'));
  const file = {
    'component-definition': {
      uuid: uuid(8),
      metadata: { title: 'Theirs', version: '1', 'oscal-version': '1.2.3', 'last-modified': '2026-12-01T00:00:00Z' },
      'import-component-definitions': [{ href: '#r' }],
      'back-matter': { resources: [{ uuid: 'r', 'document-ids': [{ identifier: 'doc-mine' }] }] },
    },
  };
  await userEvent.upload(await screen.findByTestId('resolve-ref-upload'), new File([JSON.stringify(file)], 'x.json'));
  expect(await screen.findByTestId('resolve-ref-error')).toHaveTextContent('cycle');
  expect(screen.getByTestId('open-reference')).toBeInTheDocument();
});

describe('picker in the dialog', () => {
  function dialog(onResolved = vi.fn()) {
    render(<ResolveReferenceDialog open href="#gone" targetTypes={['catalog']} onResolved={onResolved} onExternal={vi.fn()} onClose={vi.fn()} />);
    return onResolved;
  }

  it('lists workspace and library documents with their origin and filters them', async () => {
    await act(async () => {
      await create('catalog', { uuid: uuid(5), metadata: md('Hauskatalog') });
    });
    dialog();
    const list = await screen.findByTestId('resolve-ref-pick');
    const mine = await within(list).findByTestId(`resolve-ref-pick-${uuid(5)}`);
    expect(mine.closest('li')).toHaveAttribute('data-origin', 'workspace');
    const options = () => within(list).getAllByRole('listitem');
    expect(options()[0]).toHaveTextContent('Hauskatalog');
    expect(options().at(-1)).toHaveAttribute('data-origin', 'library');
    await userEvent.type(screen.getByTestId('resolve-ref-pick-search'), 'ebe77c16');
    expect(options()).toHaveLength(1);
    expect(options()[0]).toHaveTextContent('Grundschutz++');
    await userEvent.clear(screen.getByTestId('resolve-ref-pick-search'));
    await userEvent.type(screen.getByTestId('resolve-ref-pick-search'), 'zzz');
    expect(screen.getByTestId('resolve-ref-pick-none')).toBeInTheDocument();
  });

  it('imports a picked library document, then resolves to it', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      catalog: { uuid: uuid(6), metadata: { title: 'DIVA', 'last-modified': '2026-12-01T00:00:00Z', version: '1', 'oscal-version': '1.2.3' } },
    }), { status: 200 })));
    const onResolved = dialog();
    await pick('control_layer/DIVA/DIVA-resolved_catalog.json');
    await waitFor(() => expect(onResolved).toHaveBeenCalledTimes(1));
    expect(onResolved.mock.calls[0]![0].artifact.metadata.title).toBe('DIVA');
  });
});
