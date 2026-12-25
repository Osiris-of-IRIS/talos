/**
 * Asking a model on this computer (ADR-0105): one button finds what runs, what is missing is said with the step that helps, and the audit
 * page has the way for a local model. Decision IDs: ADR-0001, ADR-0105. Covers TEST-LOCAL-02.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { AutomatedAudit } from '@/features/automation/AutomatedAudit';
import { LocalModelChat } from '@/features/automation/LocalModelChat';
import { refreshAutomation, setSharing } from '@/features/automation/store';

const json = (body: object) => new Response(JSON.stringify(body));
/** By address: an answer, 'forbidden' (only without reading it), or nobody. */
const servers = (answers: Record<string, ((init?: RequestInit) => Response) | 'forbidden'>) =>
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const answer = answers[url];
    if (answer === 'forbidden' && init?.mode === 'no-cors') return new Response();
    if (typeof answer !== 'function') throw new TypeError('Failed to fetch');
    return answer(init);
  });
const show = async () => {
  const user = userEvent.setup();
  render(<MemoryRouter><LocalModelChat /></MemoryRouter>);
  await user.click(screen.getByTestId('local-find'));
  return user;
};

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  await refreshAutomation();
  await setSharing({ all: true, ssps: [] });
});
afterEach(() => vi.unstubAllGlobals());

describe('models on this computer (TEST-LOCAL-02)', () => {
  it('asks the model one chooses, whichever server has it; another one begins anew', async () => {
    const asked: string[] = [];
    servers({
      'http://localhost:11434/api/tags': () => json({ models: [{ name: 'qwen3:8b' }] }),
      'http://localhost:9931/v1/models': () => json({ data: [{ id: 'gemma' }] }),
      'http://localhost:9931/v1/chat/completions': (init) => {
        asked.push((JSON.parse(init!.body as string) as { model: string }).model);
        return json({ choices: [{ message: { role: 'assistant', content: 'Nothing is missing.' } }] });
      },
    });
    const user = await show();
    await user.selectOptions(await screen.findByTestId('local-model'), 'gemma');
    await user.type(screen.getByTestId('automation-question'), 'What is missing?');
    await user.click(screen.getByTestId('automation-ask'));
    await waitFor(() => expect(screen.getByTestId('automation-talk')).toHaveTextContent('Nothing is missing.'));
    expect(asked).toEqual(['gemma']);
    await user.selectOptions(screen.getByTestId('local-model'), 'qwen3:8b');
    expect(screen.getByTestId('automation-talk')).toBeEmptyDOMElement();
  });

  it('says what each server lacks', async () => {
    servers({ 'http://localhost:11434/api/tags': 'forbidden', 'http://localhost:1234/v1/models': 'forbidden', 'http://localhost:9931/v1/models': () => json({ data: [] }) });
    await show();
    const obstacles = await screen.findAllByTestId('local-obstacle');
    expect(obstacles.map((o) => o.dataset.server)).toEqual(['ollama', 'lmstudio', 'llamacpp']);
    expect(obstacles[0]).toHaveTextContent(`OLLAMA_ORIGINS=${window.location.origin}`);
    expect(obstacles[1]).toHaveTextContent('Enable CORS');
    expect(obstacles[2]).toHaveTextContent('no model yet');
    expect(screen.queryByTestId('local-model')).not.toBeInTheDocument();
  });

  it('says when none runs, and when the model fails', async () => {
    servers({});
    await show();
    expect(await screen.findByText(/None of these programs answers/)).toBeInTheDocument();
    servers({ 'http://localhost:8000/v1/models': () => json({ data: [{ id: 'm' }] }), 'http://localhost:8000/v1/chat/completions': () => new Response('needs --enable-auto-tool-choice', { status: 400 }) });
    await userEvent.click(screen.getByTestId('local-find'));
    await userEvent.type(await screen.findByTestId('automation-question'), 'q');
    await userEvent.click(screen.getByTestId('automation-ask'));
    await waitFor(() => expect(screen.getByTestId('local-status')).toHaveTextContent('vLLM answers with status 400. needs --enable-auto-tool-choice'));
  });

  it('the audit has a way for local models', async () => {
    render(<MemoryRouter><AutomatedAudit plan="p" ssp={undefined} /></MemoryRouter>);
    await userEvent.click(screen.getByTestId('audit-open'));
    const local = screen.getByTestId('audit-local');
    expect(local).toHaveTextContent('ollama launch claude');
    expect(local).toHaveTextContent('ollama launch codex');
    expect(local).toHaveTextContent('64,000');
    expect(screen.getByTestId('audit-instructions')).toHaveTextContent(/Without a local model: .*Anthropic/);
  });
});
