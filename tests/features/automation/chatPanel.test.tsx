/**
 * The chat beside the page (ADR-0116 §1): where a question goes, whether the model may read the open document, answers, proposals, stopping, and the
 * confirmation for a model of Ollama that runs at a provider. Decision IDs: ADR-0001, ADR-0113, ADR-0116. Covers TEST-CHAT-04.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import type { ChatModel, Recipient } from '@/features/automation/chat/conversation';
import { chooseModel, confirmRecipient, offerModels, useChat, _resetChatForTests } from '@/features/automation/chat/store';
import { refreshAutomation, setSharing, useAutomation } from '@/features/automation/store';
import { usePanelView } from '@/features/sidePanel/panelView';
import { PanelToggle, SidePanel } from '@/features/sidePanel/SidePanel';
import { _resetUserSettingsForTests } from '@/data/userSettingsStore';
import { seed, storedPlan } from '../assessmentFixtures';

const sent: { messages: { role: string; content: string }[] }[] = [];
const say = (content: string) => new Response(`${JSON.stringify({ message: { content }, done: true, prompt_eval_count: 7, eval_count: 3 })}\n`);
let answers: (() => Response | Promise<Response>)[] = [];
const model = (name: string, consent: Recipient | null = null): ChatModel => ({
  key: `ollama|${name}`, source: 'ollama', sourceName: 'Ollama', id: name, name, api: 'ollama', consent,
  send: async (body) => {
    sent.push(structuredClone(body) as (typeof sent)[number]);
    return (answers.shift() ?? (() => say('Yes.')))();
  },
});

let go: (to: string) => void;
function Page() {
  const navigate = useNavigate();
  go = (to) => void navigate(to);
  return (<><PanelToggle /><SidePanel /></>);
}
const open = async (path: string) => {
  render(<MemoryRouter initialEntries={[path]}><Page /></MemoryRouter>);
  const user = userEvent.setup();
  await user.click(await screen.findByTestId('panel-chat'));
  return user;
};
const askFor = async (user: ReturnType<typeof userEvent.setup>, question: string) => {
  await user.type(await screen.findByTestId('automation-question'), question);
  await user.click(screen.getByTestId('automation-ask'));
};
const talk = () => screen.getByTestId('automation-talk');

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  _resetUserSettingsForTests();
  _resetChatForTests();
  usePanelView.setState({ chat: false });
  sent.length = 0;
  answers = [];
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => undefined, removeEventListener: () => undefined }));
  await refreshAutomation();
  await setSharing({ all: false, ssps: [] });
});
afterEach(() => vi.unstubAllGlobals());

it('without a model it says where to connect one', async () => {
  await open('/ssps');
  expect(within(await screen.findByTestId('chat-none')).getByRole('link')).toHaveAttribute('href', '/settings?tab=automation&section=connect');
});

describe('the open document', () => {
  it('is named to the model once it is shared, and one button shares it', async () => {
    const { good } = await seed();
    offerModels('ollama', [model('qwen')]);
    const user = await open(`/ssps/${good.uuid}`);
    await waitFor(() => expect(screen.getByTestId('chat-access')).toHaveTextContent('Not shared'));
    await askFor(user, 'What is missing?');
    await waitFor(() => expect(talk()).toHaveTextContent('Yes.'));
    expect(JSON.stringify(sent[0]!.messages)).not.toContain(good.uuid);
    await user.click(screen.getByTestId('chat-share'));
    const access = screen.getByTestId('chat-access');
    await waitFor(() => expect(access).toHaveTextContent('Document shared'));
    // More on hover, and a click leads to the choice.
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    await user.hover(access);
    expect(screen.getByRole('tooltip')).toHaveTextContent('“Web 1”');
    expect(access).toHaveAttribute('href', '/settings?tab=automation&section=sharing');
    expect(screen.queryByTestId('chat-share')).not.toBeInTheDocument();
    expect(useAutomation.getState().sharing).toEqual({ all: false, ssps: [good.uuid] });
    await askFor(user, 'And now?');
    await waitFor(() => expect(JSON.stringify(sent.at(-1)!.messages)).toContain(good.uuid));
  });

  it('of an assessment: sharing it shares its SSP', async () => {
    const { good } = await seed();
    const plan = await storedPlan('Run A', good.uuid);
    offerModels('ollama', [model('qwen')]);
    const user = await open(`/assessment-plans/${plan.uuid}`);
    await user.click(await screen.findByTestId('chat-share'));
    await waitFor(() => expect(useAutomation.getState().sharing.ssps).toEqual([good.uuid]));
  });
});

describe('a conversation', () => {
  it('Enter asks, a new line does not; the answer stays on the way to another page, with the tokens', async () => {
    offerModels('ollama', [model('qwen')]);
    const user = await open('/ssps');
    await user.type(await screen.findByTestId('automation-question'), 'One{Shift>}{Enter}{/Shift}two{Enter}');
    await waitFor(() => expect(talk()).toHaveTextContent('Yes.'));
    expect(sent[0]!.messages.at(-1)!.content).toBe('One\ntwo');
    expect(screen.getByTestId('automation-question')).toHaveValue('');
    act(() => go('/assets'));
    await waitFor(() => expect(talk()).toHaveTextContent('Yes.'));
    expect(screen.getByTestId('chat-usage')).toHaveTextContent('10');
    await user.click(screen.getByTestId('chat-restart'));
    expect(screen.queryByTestId('automation-talk')).not.toBeInTheDocument();
  });

  it('what a model writes is only text', async () => {
    answers = [() => say('<img src=x onerror=alert(1)> [x](javascript:1)')];
    offerModels('ollama', [model('qwen')]);
    const user = await open('/ssps');
    await askFor(user, 'q');
    await waitFor(() => expect(talk()).toHaveTextContent('<img src=x'));
    expect(talk().querySelector('img, a')).toBeNull();
  });

  it('proposals lead to the place where one decides', async () => {
    const { good } = await seed();
    await setSharing({ all: true, ssps: [] });
    const call = { name: 'propose_implementation', arguments: { ssp: good.uuid, reason: 'r', changes: [{ control: 'K1', status: 'implemented' }] } };
    answers = [() => new Response(`${JSON.stringify({ message: { content: '', tool_calls: [{ function: call }] }, done: true })}\n`)];
    // The controls of this SSP have no component yet.
    const { ArtifactRepository } = await import('@/data/artifactRepository');
    const repo = ArtifactRepository.forType<typeof good>('systemSecurityPlan');
    const next = structuredClone(good);
    next.controlImplementation.implementedRequirements[0]!.byComponents = [{ uuid: crypto.randomUUID(), componentUuid: next.systemImplementation.components[0]!.uuid, description: 'x' }];
    await repo.update(good.uuid, next);
    offerModels('ollama', [model('qwen')]);
    await askFor(await open('/ssps'), 'Set K1 to implemented');
    expect(await screen.findByTestId('chat-proposed')).toHaveAttribute('href', '/settings?tab=automation&section=proposals');
    expect(screen.getByTestId('chat-proposed')).toHaveTextContent('1');
  });

  it('a list has the way to the choice and to the proposals too, with their number', async () => {
    offerModels('ollama', [model('qwen')]);
    await open('/ssps');
    expect(await screen.findByTestId('chat-access')).toHaveTextContent('Sharing');
    const link = screen.getByTestId('chat-proposals');
    expect(link).toHaveAttribute('href', '/settings?tab=automation&section=proposals');
    expect(link).toHaveTextContent('Proposals (0)');
  });

  it('says when a model only talks about a proposal, or its call came to nothing', async () => {
    const { good } = await seed();
    await setSharing({ all: true, ssps: [] });
    const call = { name: 'propose_implementation', arguments: { ssp: good.uuid, reason: 'r', changes: [{ control: 'nope', status: 'implemented' }] } };
    answers = [
      () => say('The weather is fine.'),
      () => say('Ich habe einen Vorschlag erstellt.'),
      () => new Response(`${JSON.stringify({ message: { content: '', tool_calls: [{ function: call }] }, done: true })}\n`),
      () => say('Done.'),
    ];
    offerModels('ollama', [model('qwen')]);
    const user = await open('/ssps');
    await askFor(user, 'a');
    await waitFor(() => expect(talk()).toHaveTextContent('weather'));
    expect(screen.queryByTestId('chat-no-proposal')).not.toBeInTheDocument();
    await askFor(user, 'b');
    expect(await screen.findByTestId('chat-no-proposal')).toHaveTextContent('no proposal');
    await askFor(user, 'c');
    await waitFor(() => expect(screen.getAllByTestId('chat-no-proposal')).toHaveLength(2));
  });

  it('a failure keeps the question, and it can be stopped', async () => {
    answers = [() => new Response('no', { status: 500 }), () => new Promise(() => undefined)];
    offerModels('ollama', [model('qwen')]);
    const user = await open('/ssps');
    await askFor(user, 'Why?');
    expect(await screen.findByTestId('chat-problem')).toHaveTextContent('Ollama answers with status 500');
    expect(screen.getByTestId('automation-question')).toHaveValue('Why?');
    expect(screen.queryByTestId('chat-stop')).not.toBeInTheDocument();
    await user.click(screen.getByTestId('automation-ask'));
    expect(await screen.findByTestId('chat-stop')).toBeInTheDocument();
  });
});

describe('where a question goes', () => {
  it('is always said; a model of Ollama in the cloud needs the confirmation first', async () => {
    offerModels('ollama', [model('qwen'), model('big', 'ollama-cloud')]);
    const user = await open('/ssps');
    expect(await screen.findByTestId('chat-where')).toHaveTextContent('stays on this computer');
    await user.selectOptions(screen.getByTestId('chat-model'), 'ollama|big');
    expect(screen.getByTestId('chat-where')).toHaveTextContent('Ollama Cloud');
    await askFor(user, 'q');
    expect(sent).toEqual([]);
    await user.click(await screen.findByTestId('consent-yes'));
    await waitFor(() => expect(talk()).toHaveTextContent('Yes.'));
    await askFor(user, 'q2');
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('Escape in the dialog closes only the dialog, and what was typed stays, also after closing the panel', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }));
    offerModels('ollama', [model('big', 'ollama-cloud')]);
    render(<MemoryRouter initialEntries={['/ssps']}><Page /></MemoryRouter>);
    const user = userEvent.setup();
    await user.click(screen.getByTestId('side-panel-toggle'));
    await user.click(await screen.findByTestId('panel-chat'));
    await askFor(user, 'A long question');
    const dialog = await screen.findByRole('dialog');
    // Leads to another page: in a tab of its own, or what was typed elsewhere is lost.
    expect(within(dialog).getByRole('link')).toHaveAttribute('target', '_blank');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('side-panel')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('side-panel')).not.toBeInTheDocument();
    await user.click(screen.getByTestId('side-panel-toggle'));
    expect(await screen.findByTestId('automation-question')).toHaveValue('A long question');
  });

  it('names the provider', async () => {
    confirmRecipient('anthropic');
    offerModels('anthropic', [{ ...model('claude'), key: 'anthropic|claude', source: 'anthropic', sourceName: 'Anthropic', consent: 'anthropic' }]);
    act(() => chooseModel('anthropic|claude'));
    await open('/ssps');
    expect(await screen.findByTestId('chat-where')).toHaveTextContent('Anthropic');
  });

  it('a server that is gone is said, and the conversation stays', async () => {
    offerModels('ollama', [model('qwen')]);
    const user = await open('/ssps');
    await askFor(user, 'q');
    await waitFor(() => expect(talk()).toHaveTextContent('Yes.'));
    act(() => offerModels('ollama', []));
    expect(screen.getByTestId('chat-none')).toBeInTheDocument();
    // Another one that is connected can be chosen.
    act(() => offerModels('lmstudio', [{ ...model('gemma'), key: 'lmstudio|gemma', source: 'lmstudio', sourceName: 'LM Studio' }]));
    expect(screen.getByTestId('chat-model')).toHaveValue('');
    expect(screen.queryByTestId('automation-ask')).not.toBeInTheDocument();
    expect(talk()).toHaveTextContent('Yes.');
    expect(useChat.getState().chosen).toBe('ollama|qwen');
  });
});
