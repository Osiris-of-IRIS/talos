/**
 * Connecting models in the settings (ADR-0116 §3, §4; ADR-0105): one button finds what runs on this computer and says what is missing; before a
 * provider, or programs through the companion, get anything, a dialog says what they will get. Decision IDs: ADR-0001, ADR-0105, ADR-0116.
 * Covers TEST-LOCAL-02, TEST-CHAT-03.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { AutomatedAudit } from '@/features/automation/AutomatedAudit';
import { confirmRecipient, isConfirmed, useChat, _resetChatForTests } from '@/features/automation/chat/store';
import { Connect } from '@/features/automation/Connect';
import * as connection from '@/features/automation/connection';
import { refreshAutomation, setSharing, useAutomation } from '@/features/automation/store';

const asked: string[] = [];
/** By address: an answer, 'forbidden' (only without reading it), or nobody. */
const servers = (answers: Record<string, (() => Response) | 'forbidden'>) =>
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    asked.push(url);
    const answer = answers[url.split('?')[0]!];
    if (answer === 'forbidden' && init?.mode === 'no-cors') return new Response();
    if (typeof answer !== 'function') throw new TypeError('Failed to fetch');
    return answer();
  });
const show = () => {
  render(<MemoryRouter><Connect /></MemoryRouter>);
  return userEvent.setup();
};
const claude = { 'https://api.anthropic.com/v1/models': () => Response.json({ data: [{ id: 'claude-opus-5-6', display_name: 'Claude Opus 5.6' }] }) };
const connectClaude = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.selectOptions(screen.getByTestId('chat-provider'), 'anthropic');
  await user.type(screen.getByTestId('chat-key'), 'sk-1');
  await user.click(screen.getByTestId('chat-provider-connect'));
};

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  _resetChatForTests();
  asked.length = 0;
  await refreshAutomation();
  useAutomation.setState({ connected: false });
  await setSharing({ all: true, ssps: [] });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('models on this computer (TEST-LOCAL-02)', () => {
  it('finds them without a question, and leads to the documents', async () => {
    servers({ 'http://localhost:11434/api/tags': () => Response.json({ models: [{ name: 'qwen3:8b' }] }), 'http://localhost:9931/v1/models': () => Response.json({ data: [{ id: 'gemma' }] }) });
    await show().click(screen.getByTestId('local-find'));
    expect(await screen.findByTestId('chat-ready')).toHaveTextContent('2 models');
    expect(within(screen.getByTestId('chat-ready')).getByRole('link')).toHaveAttribute('href', '/ssps');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('says what each server lacks', async () => {
    servers({ 'http://localhost:11434/api/tags': 'forbidden', 'http://localhost:1234/v1/models': 'forbidden', 'http://localhost:9931/v1/models': () => Response.json({ data: [] }) });
    await show().click(screen.getByTestId('local-find'));
    const obstacles = await screen.findAllByTestId('local-obstacle');
    expect(obstacles.map((o) => o.dataset.server)).toEqual(['ollama', 'lmstudio', 'llamacpp']);
    expect(obstacles[0]).toHaveTextContent(`OLLAMA_ORIGINS=${window.location.origin}`);
    expect(obstacles[1]).toHaveTextContent('Enable CORS');
    expect(obstacles[2]).toHaveTextContent('no model yet');
    expect(screen.queryByTestId('chat-ready')).not.toBeInTheDocument();
  });

  it('says when none runs', async () => {
    servers({});
    await show().click(screen.getByTestId('local-find'));
    expect(await screen.findByText(/None of these programs answers/)).toBeInTheDocument();
  });

  it('the audit has a way for local models', async () => {
    render(<MemoryRouter><AutomatedAudit plan="p" ssp={undefined} open onClose={() => {}} /></MemoryRouter>);
    const local = screen.getByTestId('audit-local');
    expect(local).toHaveTextContent('ollama launch claude');
    expect(local).toHaveTextContent('ollama launch codex');
    expect(local).toHaveTextContent('64,000');
    expect(screen.getByTestId('audit-instructions')).toHaveTextContent(/Without a local model: .*Anthropic/);
  });
});

describe('a provider (TEST-CHAT-03)', () => {
  it('a dialog says who gets what, before anything is sent; "cancel" sends nothing', async () => {
    servers(claude);
    const user = show();
    await connectClaude(user);
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Anthropic');
    expect(dialog).toHaveTextContent('everything in your workspace');
    expect(dialog).toHaveTextContent('30 days');
    await user.click(within(dialog).getByTestId('consent-no'));
    expect(asked).toEqual([]);
    expect(isConfirmed('anthropic')).toBe(false);
    expect(screen.getByTestId('chat-key')).toHaveValue('sk-1');
  });

  it('confirmed, it connects and forgets the key in the field; the next time nobody asks', async () => {
    servers(claude);
    const user = show();
    await connectClaude(user);
    await user.click(await screen.findByTestId('consent-yes'));
    const connected = await screen.findByTestId('chat-provider-connected');
    expect(connected).toHaveTextContent('Anthropic');
    await user.click(within(connected).getByRole('button'));
    expect(useChat.getState().models).toEqual([]);
    expect(screen.getByTestId('chat-key')).toHaveValue('');
    await connectClaude(user);
    expect(await screen.findByTestId('chat-provider-connected')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('says when the key is wrong', async () => {
    servers({ 'https://api.anthropic.com/v1/models': () => Response.json({}, { status: 401 }) });
    confirmRecipient('anthropic');
    await connectClaude(show());
    expect(await screen.findByTestId('chat-provider-problem')).toHaveTextContent('Anthropic does not accept this key');
  });

  it('the key is hidden while one types it', () => {
    show();
    expect(screen.getByTestId('chat-key')).toHaveAttribute('type', 'password');
    expect(screen.getByTestId('chat-key')).toHaveAttribute('autocomplete', 'off');
  });
});

describe('programs through the companion (TEST-CHAT-03)', () => {
  const connect = () =>
    vi.spyOn(connection, 'connect').mockImplementation(async () => {
      useAutomation.setState({ connected: true });
      return null;
    });
  const enter = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.type(screen.getByTestId('automation-code'), 'code');
    await user.click(screen.getByTestId('automation-connect'));
  };

  it('asks before it connects; allowed, programs may read', async () => {
    const spy = connect();
    const user = show();
    await enter(user);
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Claude Code');
    expect(spy).not.toHaveBeenCalled();
    await user.click(within(dialog).getByTestId('consent-yes'));
    await waitFor(() => expect(spy).toHaveBeenCalledWith('code'));
    expect(isConfirmed('programs')).toBe(true);
    expect(await screen.findByTestId('companion-programs')).toHaveAttribute('data-done', 'true');
  });

  it('only for models on this computer: connects, programs stay out, and can be let in later', async () => {
    const spy = connect();
    const user = show();
    await enter(user);
    await user.click(await screen.findByTestId('consent-local'));
    await waitFor(() => expect(spy).toHaveBeenCalled());
    expect(isConfirmed('programs')).toBe(false);
    expect(await screen.findByTestId('companion-programs')).toHaveAttribute('data-done', 'false');
    await user.click(screen.getByTestId('automation-allow-programs'));
    await user.click(await screen.findByTestId('consent-yes'));
    expect(isConfirmed('programs')).toBe(true);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('closed without a choice: does not connect', async () => {
    const spy = connect();
    const user = show();
    await enter(user);
    await user.click(within(await screen.findByRole('dialog')).getByTestId('modal-close'));
    expect(spy).not.toHaveBeenCalled();
  });
});
