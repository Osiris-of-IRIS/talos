/**
 * The automation page (ADR-0092): proposals, what one needs to decide about them, and the decision; what is shared, results from a file, the sign in the top bar.
 * Decision IDs: ADR-0001, ADR-0092. Covers TEST-AUTO-05.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { useAssetsStore } from '@/features/assets/store';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { AutomationStatus } from '@/features/automation/AutomationStatus';
import { assessmentRowsOf } from '@/data/assessmentPlanGeneration';
import { accept } from '@/features/automation/accept';
import { runOperation } from '@/features/automation/operations';
import { addProposals, refreshAutomation, rememberCompanion, useAutomation } from '@/features/automation/store';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { SystemSecurityPlan } from '@/models/ssp';
import { I18nProvider } from '@/shared/i18n';
import { de, en } from '../../resolvedTexts';

const ALL = { all: true, ssps: [] };
const controlsOf = async (status?: string) => ((await runOperation('get_ssp_controls', { ssp: 'S001', ...(status ? { status } : {}) }, 't', ALL)) as { controls: { id: string }[] }).controls.map((c) => c.id);
const propose = (operation: string, args: object) => runOperation(operation, args, 'claude-code 2.1', ALL);
const results = (ids: string[]) => ({ plan: 'S001', tool: 'OpenSCAP 1.4', results: ids.map((control) => ({ control, state: 'satisfied', evidence: '<b>closed</b> [x](javascript:1)' })) });

const show = (at = '/settings?tab=automation') =>
  render(
    <I18nProvider language="en">
      <MemoryRouter initialEntries={[at]}>
        <AutomationStatus />
        <SettingsPage />
      </MemoryRouter>
    </I18nProvider>,
  );

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  await refreshAutomation();
  await useAssetsStore.getState().loadExample('merge');
});

describe('proposals', () => {
  it('changes of an SSP are decided one by one; there is no button for all', async () => {
    const ids = (await controlsOf()).slice(0, 2);
    await propose('propose_implementation', { ssp: 'S001', reason: 'Read the policy', changes: ids.map((control) => ({ control, description: 'Set by policy 7' })) });
    show();
    expect(await screen.findByTestId('automation-status')).toHaveAccessibleName('2 open proposals');
    const call = await screen.findByTestId('automation-call');
    expect(call).toHaveTextContent('Read the policy');
    expect(call).toHaveTextContent('claude-code 2.1');
    expect(screen.queryByTestId('automation-accept-all')).not.toBeInTheDocument();
    await userEvent.click(screen.getAllByTestId('automation-accept')[0]!);
    await waitFor(() => expect(screen.getAllByTestId('automation-proposal')[0]).toHaveAttribute('data-state', 'accepted'));
    await userEvent.click(screen.getByTestId('automation-reject'));
    expect(await screen.findByTestId('automation-none')).toBeInTheDocument();
    expect(within(screen.getByTestId('automation-decided')).getAllByTestId('automation-proposal').map((r) => r.dataset.state)).toEqual(['accepted', 'rejected']);
    expect(screen.queryByTestId('automation-status')).not.toBeInTheDocument();
  });

  it('results of a tool can be accepted all at once; what a program wrote is only text', async () => {
    await propose('propose_results', results(await controlsOf()));
    show();
    expect((await screen.findAllByText('<b>closed</b> [x](javascript:1)')).length).toBe(18);
    await userEvent.click(screen.getByTestId('automation-accept-all'));
    await waitFor(() => expect(screen.getByTestId('automation-none')).toBeInTheDocument());
    expect(useAutomation.getState().proposals.every((p) => p.state === 'accepted')).toBe(true);
  });
});

describe('what one needs to decide', () => {
  const opened = async (testId: string) => {
    const details = await screen.findByTestId(testId);
    await userEvent.click(within(details).getByText(/./, { selector: 'summary' }));
    return details;
  };
  /** BSI's catalog is not loaded in tests: one that says what each control of the SSP requires. */
  const loadCatalog = async () => {
    const controls = (await controlsOf()).map((id) => ({ id, title: `Title of ${id}`, parts: [{ id: `${id}_stm`, name: 'statement', prose: `The system MUST do what ${id} asks.` }] }));
    const metadata = { title: 'Catalog', version: '1', oscalVersion: '1.2.3', lastModified: '2026-01-01T00:00:00Z' };
    await ArtifactRepository.forType('catalog').create({ uuid: crypto.randomUUID(), type: 'catalog', origin: 'library', artifact: { uuid: crypto.randomUUID(), metadata, controls } });
  };
  const stored = (type: 'assessmentPlan' | 'planOfActionAndMilestones') => ArtifactRepository.forType(type).getAll();

  it('says where to check and what happens then', async () => {
    show('/settings?tab=automation&section=proposals');
    expect(await screen.findByTestId('automation-intro')).toHaveTextContent(/Check here.*only when you accept/s);
  });

  it('a change of an SSP: what the control requires, on demand', async () => {
    await loadCatalog();
    const [id] = await controlsOf();
    await propose('propose_implementation', { ssp: 'S001', reason: 'r', changes: [{ control: id!, description: 'Set by policy 7' }] });
    show();
    const words = `The system MUST do what ${id} asks.`;
    expect(await screen.findByTestId('automation-requires')).not.toHaveTextContent(words);
    const details = await opened('automation-requires');
    await waitFor(() => expect(details).toHaveTextContent(words));
  });

  it('results of a tool: the same', async () => {
    await loadCatalog();
    const [id] = await controlsOf();
    await propose('propose_results', results([id!]));
    show();
    const details = await opened('automation-requires');
    expect(await within(details).findByTestId('control-display')).toBeInTheDocument();
  });

  it('a control of a catalog that is not loaded: says so', async () => {
    const [id] = await controlsOf();
    await propose('propose_implementation', { ssp: 'S001', reason: 'r', changes: [{ control: id!, description: 'x' }] });
    show();
    expect(await opened('automation-requires')).toHaveTextContent(/What is required/);
    expect(await screen.findByText(/does not know this control/)).toBeInTheDocument();
  });

  it('a new plan: its controls, before anything is stored; accepting writes the same', async () => {
    await loadCatalog();
    const before = (await stored('assessmentPlan')).length;
    await propose('propose_plan', { ssp: 'S001', title: 'Audit 2027', reason: 'Yearly' });
    show();
    const details = await opened('automation-preview');
    const shown = (await within(details).findAllByTestId('automation-preview-row')).map((r) => r.dataset.controlId);
    expect(within(details).getByText(/^Audit 2027/)).toBeInTheDocument();
    expect(await stored('assessmentPlan')).toHaveLength(before);
    await userEvent.click(screen.getByTestId('automation-accept'));
    await screen.findByTestId('automation-none');
    const plan = (await stored('assessmentPlan')).map((r) => r.artifact as unknown as AssessmentPlan).find((p) => p.metadata.title.startsWith('Audit 2027'))!;
    expect(assessmentRowsOf(plan).map((r) => r.controlId)).toEqual(shown);
  });

  it('a new POA&M: its items with evidence, before anything is stored', async () => {
    const [id] = await controlsOf();
    await propose('propose_results', { plan: 'S001', tool: 'Scan', results: [{ control: id, state: 'not-satisfied', evidence: 'Port 445 is open' }] });
    await accept(useAutomation.getState().proposals.map((p) => p.id));
    const made = (await ArtifactRepository.forType<AssessmentPlan>('assessmentResults').getAll()).find((r) => r.artifact.metadata.title.includes('Scan'))!;
    const before = (await stored('planOfActionAndMilestones')).length;
    await propose('propose_poam', { results: made.uuid, reason: 'One failed' });
    show();
    const details = await opened('automation-preview');
    expect(await within(details).findAllByTestId('automation-preview-row')).toHaveLength(1);
    expect(details).toHaveTextContent('Port 445 is open');
    expect(await stored('planOfActionAndMilestones')).toHaveLength(before);
  });

  it('a document that is gone: the preview says why there is none', async () => {
    await loadCatalog();
    await propose('propose_plan', { ssp: 'S001', title: 'Audit 2027', reason: 'Yearly' });
    await ArtifactRepository.forType('systemSecurityPlan').delete(useAutomation.getState().proposals[0]!.document.uuid);
    show();
    await opened('automation-preview');
    expect(await screen.findByText(/cannot be created/)).toBeInTheDocument();
  });

  it('a program learns the place, by the names the page has', async () => {
    const [id] = await controlsOf();
    const answer = (await propose('propose_implementation', { ssp: 'S001', reason: 'r', changes: [{ control: id!, description: 'x' }] })) as { note: string };
    for (const texts of [en, de] as Record<string, string>[]) expect(answer.note).toContain(`"${texts.common_settings}" > "${texts.settings_tab_automation}" > "${texts.auto_tab_proposals}"`);
  });
});

it('shares nothing at first, and says so where one connects', async () => {
  show('/settings?tab=automation&section=sharing');
  const [first] = await screen.findAllByTestId('sharing-ssp');
  expect(screen.getAllByTestId('sharing-ssp').every((c) => !(c as HTMLInputElement).checked)).toBe(true);
  await userEvent.click(screen.getByTestId('tab-connect'));
  expect(screen.getAllByTestId('automation-shared')[0]).toHaveTextContent('may not read any');
  expect(screen.getByRole('note')).toHaveTextContent('Anthropic');
  act(() => {
    // Two clicks before the first is stored: none is lost.
    const [, second] = screen.getAllByTestId('sharing-ssp');
    first!.click();
    second!.click();
  });
  await waitFor(() => expect(screen.getAllByTestId('automation-shared')[0]).toHaveTextContent('may read 2 SSP'));
  await userEvent.click(screen.getAllByTestId('sharing-ssp')[1]!);
  await waitFor(() => expect(screen.getAllByTestId('automation-shared')[0]).toHaveTextContent('may read 1 SSP'));
  await userEvent.click(screen.getByTestId('sharing-all'));
  await waitFor(() => expect(screen.getAllByTestId('automation-shared')[0]).toHaveTextContent('everything'));
  expect((await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').getAll()).length).toBeGreaterThan(1);
});

describe('the companion: installed, connected, up to date', () => {
  const LATEST = '1.2.0'; // vitest.config.ts
  const connect = () => show('/settings?tab=automation&section=connect');
  const done = async () => {
    await screen.findByTestId('companion-installed');
    return ['installed', 'connected', 'current'].map((s) => screen.queryByTestId(`companion-${s}`)?.dataset.done);
  };
  afterEach(() => useAutomation.setState({ connected: false }));

  it('nothing is checked at first, and all steps are there', async () => {
    connect();
    expect(await done()).toEqual(['false', 'false', undefined]);
    expect(screen.getByTestId('automation-download')).toBeInTheDocument();
  });
  it('connected and current: all checked, no steps', async () => {
    await rememberCompanion(LATEST);
    useAutomation.setState({ connected: true });
    connect();
    expect(await done()).toEqual(['true', 'true', 'true']);
    expect(screen.getByTestId('companion-current')).toHaveTextContent(LATEST);
    expect(screen.queryByTestId('automation-download')).not.toBeInTheDocument();
    expect(screen.queryByTestId('automation-code')).not.toBeInTheDocument();
  });
  it('an old one: says which version is new and offers it, also while connected', async () => {
    await rememberCompanion('1.1.9');
    useAutomation.setState({ connected: true });
    connect();
    expect(await done()).toEqual(['true', 'true', 'false']);
    expect(screen.getByTestId('companion-current')).toHaveTextContent(/1\.1\.9.*1\.2\.0/);
    expect(screen.getByTestId('automation-download')).toBeInTheDocument();
  });
  it('seen before: installed, and only the steps to start it, until one asks for all', async () => {
    await rememberCompanion(LATEST);
    await addProposals([]); // another change of the row keeps it
    useAutomation.setState({ companion: null });
    await refreshAutomation();
    connect();
    expect(await done()).toEqual(['true', 'false', 'true']);
    expect(screen.getByTestId('automation-start')).toBeInTheDocument();
    expect(screen.queryByTestId('automation-download')).not.toBeInTheDocument();
    await userEvent.click(screen.getByTestId('automation-all-steps'));
    expect(screen.getByTestId('automation-download')).toBeInTheDocument();
  });
});

describe('the steps for the companion', () => {
  const as = (userAgent: string) => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent);
  afterEach(() => vi.restoreAllMocks());
  it('are for this system first; the others are one click away, with the same file', async () => {
    as('Mozilla/5.0 (Windows NT 10.0; Win64; x64)');
    show('/settings?tab=automation&section=connect');
    expect(await screen.findByRole('radio', { name: 'Windows' })).toBeChecked();
    expect(screen.getByTestId('automation-start')).toHaveTextContent('cd $HOME\\Downloads; node talos-companion.mjs serve');
    const file = screen.getByTestId('automation-download').getAttribute('href');
    await userEvent.click(screen.getByRole('radio', { name: 'macOS' }));
    expect(screen.getByTestId('automation-start')).toHaveTextContent('cd ~/Downloads && node talos-companion.mjs serve');
    expect(screen.getByTestId('automation-download')).toHaveAttribute('href', file);
  });
  it('say on a phone that it needs a computer, and can still be read', async () => {
    as('Mozilla/5.0 (Linux; Android 16; Pixel 10)');
    show('/settings?tab=automation&section=connect');
    expect(await screen.findByTestId('automation-no-computer')).toBeInTheDocument();
    expect(screen.getAllByRole('radio').some((r) => (r as HTMLInputElement).checked)).toBe(false);
    expect(screen.getByTestId('automation-start')).toHaveTextContent('node talos-companion.mjs serve');
  });
});

describe('a file of a tool', () => {
  const file = (content: unknown) => new File([typeof content === 'string' ? content : JSON.stringify(content)], 'scan.json', { type: 'application/json' });
  it('becomes proposals without sharing anything', async () => {
    const [control] = await controlsOf();
    show('/settings?tab=automation&section=tools');
    await userEvent.upload(await screen.findByTestId('automation-file'), file(results([control!, 'XX.9'])));
    expect(await screen.findByTestId('automation-file-outcome')).toHaveTextContent(/1 proposals read.*XX\.9/);
    expect(useAutomation.getState().proposals).toMatchObject([{ source: 'scan.json', reason: 'OpenSCAP 1.4', state: 'open' }]);
    expect(useAutomation.getState().sharing).toEqual({ all: false, ssps: [] });
  });
  it.each([['no JSON', '{'], ['another format', { tool: 'x' }], ['an unknown plan', { plan: 'nope', tool: 't', results: [{ control: 'c', state: 'satisfied', evidence: 'e' }] }]])('says what is wrong: %s', async (_n, content) => {
    show('/settings?tab=automation&section=tools');
    await userEvent.upload(await screen.findByTestId('automation-file'), file(content));
    expect(await screen.findByRole('alert')).toHaveTextContent('could not read the file');
    expect(useAutomation.getState().proposals).toEqual([]);
  });
});
