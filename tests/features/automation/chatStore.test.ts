/**
 * Who a question goes to (ADR-0116 §3, §4): nothing leaves for a provider before the user confirmed it once, a key is kept in memory only, models on
 * this computer are found straight or through the companion, and programs of the companion wait for the same confirmation.
 * Decision IDs: ADR-0001, ADR-0092, ADR-0105, ADR-0116. Covers TEST-CHAT-02.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests, getDb } from '@/data/db';
import { PROVIDERS, connectProvider, findLocalModels, preferred } from '@/features/automation/chat/providers';
import { ask, chooseModel, confirmRecipient, currentModel, disconnect, isConfirmed, restart, stop, useChat, _resetChatForTests } from '@/features/automation/chat/store';
import { runForProgram } from '@/features/automation/connection';
import { SERVERS } from '@/features/automation/localModels';
import { runOperation } from '@/features/automation/operations';
import { refreshAutomation, setSharing } from '@/features/automation/store';
import { logger } from '@/shared/logger';

const KEY = 'sk-very-secret';
const calls: { url: string; init: RequestInit }[] = [];
const claude = (text: string) =>
  [
    { type: 'message_start', message: { usage: { input_tokens: 5 } } },
    { type: 'content_block_start', index: 0, content_block: { type: 'text', text } },
    { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 1 } },
    { type: 'message_stop' },
  ].map((e) => `data: ${JSON.stringify(e)}\n\n`).join('');
type Answers = Record<string, (init: RequestInit) => Response | Promise<Response>>;
const net = (answers: Answers) =>
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    const answer = answers[url.split('?')[0]!];
    if (!answer) throw new TypeError('Failed to fetch');
    return answer(init);
  });
const anthropic: Answers = {
  'https://api.anthropic.com/v1/models': () => Response.json({ data: [{ id: 'claude-haiku-5-5', display_name: 'Claude Haiku 5.5' }, { id: 'claude-opus-5-6', display_name: 'Claude Opus 5.6' }] }),
  'https://api.anthropic.com/v1/messages': () => new Response(claude('Yes.')),
};
const turns = () => useChat.getState().turns;

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  _resetChatForTests();
  calls.length = 0;
  await refreshAutomation();
  await setSharing({ all: true, ssps: [] });
});
afterEach(() => vi.unstubAllGlobals());

describe('a provider', () => {
  it('gets nothing, not even the key, before the user confirmed it', async () => {
    net(anthropic);
    await expect(connectProvider('anthropic', KEY)).rejects.toThrow(/confirm/);
    expect(calls).toEqual([]);
    confirmRecipient('openai'); // another one does not count
    await expect(connectProvider('anthropic', KEY)).rejects.toThrow(/confirm/);
    expect(calls).toEqual([]);
  });

  it('confirmed once: connects, prefers Opus, answers, and is not asked about again', async () => {
    net(anthropic);
    confirmRecipient('anthropic');
    await connectProvider('anthropic', KEY);
    expect(currentModel()).toMatchObject({ id: 'claude-opus-5-6', name: 'Claude Opus 5.6', consent: 'anthropic' });
    await ask('Is there a wiki?', null);
    expect(turns()).toMatchObject([{ role: 'user', text: 'Is there a wiki?' }, { role: 'model', text: 'Yes.', name: 'Claude Opus 5.6' }]);
    expect(useChat.getState()).toMatchObject({ busy: false, problem: null, usage: { input: 5, output: 1 } });
    const { headers } = calls.at(-1)!.init as { headers: Record<string, string> };
    expect(headers).toMatchObject({ 'x-api-key': KEY, 'anthropic-dangerous-direct-browser-access': 'true', 'anthropic-version': '2026-10-21' });
    disconnect('anthropic');
    expect(currentModel()).toBeUndefined();
    expect(isConfirmed('anthropic')).toBe(true);
  });

  it('the key is in no store, no log and no state', async () => {
    net(anthropic);
    confirmRecipient('anthropic');
    await connectProvider('anthropic', KEY);
    await ask('q', null);
    const db = await getDb();
    const stored = await Promise.all([...db.objectStoreNames].map((name) => db.getAll(name)));
    expect(JSON.stringify([stored, logger.getBuffer(), { ...localStorage }, { ...sessionStorage }])).not.toContain(KEY);
    expect(JSON.stringify({ ...useChat.getState(), models: [] })).not.toContain(KEY);
    expect(calls.every((c) => !c.url.includes(KEY))).toBe(true);
  });

  it('a wrong key connects nothing', async () => {
    net({ 'https://api.anthropic.com/v1/models': () => Response.json({ error: { message: 'invalid x-api-key' } }, { status: 401 }) });
    confirmRecipient('anthropic');
    await expect(connectProvider('anthropic', KEY)).rejects.toMatchObject({ code: 'model-key' });
    expect(useChat.getState().models).toEqual([]);
  });

  it('OpenRouter lists any model without a key, so the key is checked first; only models that can use operations are offered', async () => {
    const models = () => Response.json({ data: [{ id: 'a/b', name: 'B', supported_parameters: ['tools'] }, { id: 'a/c', name: 'C', supported_parameters: [] }] });
    net({ 'https://openrouter.ai/api/v1/models': models, 'https://openrouter.ai/api/v1/key': () => Response.json({}, { status: 401 }) });
    confirmRecipient('openrouter');
    await expect(connectProvider('openrouter', KEY)).rejects.toMatchObject({ code: 'model-key' });
    net({ 'https://openrouter.ai/api/v1/models': models, 'https://openrouter.ai/api/v1/key': () => Response.json({ data: {} }) });
    await connectProvider('openrouter', KEY);
    expect(useChat.getState().models.map((m) => m.id)).toEqual(['a/b']);
  });

  it('OpenAI: models for text only, the newest first', async () => {
    const data = [['gpt-4.1', 1], ['gpt-9-pro', 11], ['gpt-9', 9], ['gpt-9-chat-latest', 12], ['o4-mini-deep-research', 12], ['o1-mini', 2], ['gpt-9-audio-preview', 9], ['text-embedding-3', 9], ['whisper-1', 9], ['gpt-image-2', 9]].map(([id, created]) => ({ id, created }));
    net({ 'https://api.openai.com/v1/models': () => Response.json({ data }) });
    confirmRecipient('openai');
    await connectProvider('openai', KEY);
    expect(useChat.getState().models.map((m) => m.id)).toEqual(['gpt-9-pro', 'gpt-9', 'gpt-4.1']);
    expect(currentModel()!.id).toBe('gpt-9'); // not the dearest
  });

  it('the page may reach exactly these providers', () => {
    const allowed = /connect-src ([^;]*)/.exec(readFileSync('index.html', 'utf8'))![1]!.split(' ');
    expect(allowed.sort()).toEqual(["'self'", 'https://raw.githubusercontent.com', 'https://api.github.com', 'http://127.0.0.1:4747', ...SERVERS.map((s) => s.url), ...PROVIDERS.map((p) => new URL(p.models).origin)].sort());
  });
});

describe('models on this computer', () => {
  const tags = { models: [{ name: 'qwen3:8b' }, { name: 'big', remote_host: 'https://ollama.com:443' }] };
  it('need no confirmation, but one that Ollama runs at a provider does', async () => {
    net({ 'http://localhost:11434/api/tags': () => Response.json(tags), 'http://localhost:11434/api/chat': () => new Response('{"message":{"content":"Hi"},"done":true}\n') });
    await findLocalModels();
    expect(useChat.getState().models.map((m) => [m.id, m.consent])).toEqual([['qwen3:8b', null], ['big', 'ollama-cloud']]);
    await ask('q', null);
    expect(turns().at(-1)).toMatchObject({ text: 'Hi' });
    chooseModel('ollama|big');
    expect(turns()).toEqual([]); // another one begins anew
    const before = calls.length;
    await expect(ask('q', null)).rejects.toThrow(/confirm/);
    expect(calls.length).toBe(before);
    expect(turns()).toEqual([]);
    confirmRecipient('ollama-cloud');
    await ask('q', null);
    expect(turns()).toHaveLength(2);
  });

  it('connecting a provider does not end a conversation', async () => {
    net({ ...anthropic, 'http://localhost:11434/api/tags': () => Response.json(tags), 'http://localhost:11434/api/chat': () => new Response('{"message":{"content":"Hi"},"done":true}\n') });
    await findLocalModels();
    await ask('q', null);
    confirmRecipient('anthropic');
    await connectProvider('anthropic', KEY);
    expect(currentModel()!.source).toBe('ollama');
    expect(turns()).toHaveLength(2);
    expect(useChat.getState().models.map((m) => m.source)).toContain('anthropic');
  });

  it('a provider that is connected is not replaced as the chosen model by a search', async () => {
    net({ ...anthropic, 'http://localhost:11434/api/tags': () => Response.json(tags) });
    confirmRecipient('anthropic');
    await connectProvider('anthropic', KEY);
    await findLocalModels();
    expect(currentModel()!.source).toBe('anthropic');
  });
});

describe('programs of the companion', () => {
  it('read nothing until the user confirmed that they may', async () => {
    await expect(runForProgram('search', { text: '' }, 'claude-code 2.1')).rejects.toThrow(/has not allowed programs/);
    confirmRecipient('programs');
    await expect(runForProgram('search', { text: '' }, 'claude-code 2.1')).resolves.toEqual([]);
  });
});

describe('a conversation', () => {
  const connect = async (more: Answers = {}) => {
    net({ ...anthropic, ...more });
    confirmRecipient('anthropic');
    await connectProvider('anthropic', KEY);
  };
  const sentText = () => JSON.stringify(JSON.parse(calls.at(-1)!.init.body as string));

  it('says which document is open, once, until it is another one', async () => {
    await connect();
    const document = { type: 'systemSecurityPlan', uuid: 'u1', title: 'Mail "x"' };
    await ask('What is missing?', document);
    await ask('And then?', document);
    expect(sentText().match(/u1/g)).toHaveLength(1);
    await ask('And here?', { ...document, uuid: 'u2' });
    expect(sentText()).toContain('u2');
    expect(turns()[0]).toEqual({ role: 'user', text: 'What is missing?', name: '' });
  });

  it('after a failure the question can be asked again, and the model does not know of the first try', async () => {
    let fail = true;
    await connect({ 'https://api.anthropic.com/v1/messages': () => (fail ? Response.json({ error: { message: 'x' } }, { status: 500 }) : new Response(claude('Yes.'))) });
    await ask('First', null);
    expect(useChat.getState()).toMatchObject({ busy: false, problem: { code: 'model-status' }, draft: 'First' });
    fail = false;
    await ask('First', null);
    expect((JSON.parse(calls.at(-1)!.init.body as string) as { messages: unknown[] }).messages).toHaveLength(1);
    expect(turns()).toHaveLength(2);
    expect(useChat.getState().problem).toBeNull();
  });

  it('can be stopped, and begins anew on request', async () => {
    await connect({ 'https://api.anthropic.com/v1/messages': (init) => new Promise((_, reject) => init.signal!.addEventListener('abort', () => reject(init.signal!.reason as Error))) });
    const asked = ask('Long one', null);
    await vi.waitFor(() => expect(useChat.getState().busy).toBe(true));
    stop();
    await asked;
    expect(useChat.getState()).toMatchObject({ busy: false, problem: null, draft: 'Long one' });
    restart();
    expect(useChat.getState()).toMatchObject({ turns: [], usage: { input: 0, output: 0 } });
  });

  it('on the way to a page the model may not read, it learns that the document is no longer open', async () => {
    await connect();
    await ask('What is missing?', { type: 'systemSecurityPlan', uuid: 'u1', title: 'Mail' });
    await ask('And in this?', null);
    const { messages } = JSON.parse(calls.at(-1)!.init.body as string) as { messages: { content: string }[] };
    expect(messages.at(-1)!.content).toMatch(/no longer has .*open.*And in this\?$/s);
    await ask('And now?', null);
    expect(sentText().match(/no longer/g)).toHaveLength(1);
    await ask('Back', { type: 'systemSecurityPlan', uuid: 'u1', title: 'Mail' });
    expect(sentText().match(/u1/g)).toHaveLength(2);
  });

  it('what was proposed before a failure is still said: asking again would propose it twice', async () => {
    const { useAssetsStore } = await import('@/features/assets/store');
    await useAssetsStore.getState().loadExample('merge');
    const { controls } = (await runOperation('get_ssp_controls', { ssp: 'S001', status: 'planned' }, 'test', { all: true, ssps: [] })) as { controls: { id: string }[] };
    const args = JSON.stringify({ ssp: 'S001', reason: 'r', changes: [{ control: controls[0]!.id, status: 'implemented' }] });
    const call = [
      { type: 'message_start', message: {} },
      { type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'c', name: 'propose_implementation', input: {} } },
      { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: args } },
      { type: 'message_delta', delta: { stop_reason: 'tool_use' } },
      { type: 'message_stop' },
    ].map((e) => `data: ${JSON.stringify(e)}\n\n`).join('');
    let first = true;
    await connect({
      'https://api.anthropic.com/v1/messages': () => {
        if (!first) return Response.json({}, { status: 429 });
        first = false;
        return new Response(call);
      },
    });
    await ask('Plan it', null);
    expect(useChat.getState()).toMatchObject({ problem: { code: 'model-busy' }, proposed: 1, draft: 'Plan it' });
    restart();
    expect(useChat.getState().proposed).toBe(0);
  });

  it('an empty answer is a problem, not silence', async () => {
    await connect({ 'https://api.anthropic.com/v1/messages': () => new Response(claude('')) });
    await ask('q', null);
    expect(useChat.getState()).toMatchObject({ turns: [], problem: { code: 'model-empty' }, draft: 'q' });
  });

  it('after a disconnect another model takes over', async () => {
    await connect({ 'http://localhost:11434/api/tags': () => Response.json({ models: [{ name: 'qwen' }] }) });
    await findLocalModels();
    disconnect('anthropic');
    expect(currentModel()).toMatchObject({ id: 'qwen' });
  });

  it('changing the model while one answers stops it, and its late answer goes nowhere', async () => {
    let answer!: (r: Response) => void;
    await connect({ 'https://api.anthropic.com/v1/messages': () => new Promise((resolve) => (answer = resolve)) });
    const asked = ask('q', null);
    await vi.waitFor(() => expect(answer).toBeDefined());
    chooseModel('anthropic|claude-haiku-5-5');
    answer(new Response(claude('Late')));
    await asked;
    expect(useChat.getState()).toMatchObject({ turns: [], busy: false });
  });
});

it('prefers what is named, else the first', () => {
  expect(preferred([{ id: 'b' }, { id: 'claude-opus-5-6' }])).toEqual({ id: 'claude-opus-5-6' });
  expect(preferred([{ id: 'b' }, { id: 'a' }])).toEqual({ id: 'b' });
});
