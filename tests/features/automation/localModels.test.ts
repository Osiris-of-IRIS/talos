/**
 * Language models on this computer (ADR-0092 §3, ADR-0105): TALOS finds the servers that run, says which one does not allow the page, and talks to
 * each in its own way; the operations are run by TALOS, and a conversation ends. Covers TEST-AUTO-03, TEST-LOCAL-01.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { askModel, findServers, SERVERS, type LocalServer } from '@/features/automation/localModels';

// adr_refs: ["ADR-0001", "ADR-0092", "ADR-0105"]
const server = (id: string): LocalServer => SERVERS.find((s) => s.id === id)!;
const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status });

interface Sent {
  url: string;
  body: { messages: Record<string, unknown>[]; tools: { function: { name: string } }[]; options?: object };
}
/** Answers in the form of the server: Ollama's own, or that of OpenAI. */
const answers = (kind: 'ollama' | 'openai', ...messages: object[]) => {
  const sent: Sent[] = [];
  let i = 0;
  const fetcher = vi.fn(async (url: string, init: RequestInit) => {
    sent.push({ url, body: JSON.parse(init.body as string) });
    const message = messages[Math.min(i++, messages.length - 1)];
    return json(kind === 'ollama' ? { message } : { choices: [{ message }] });
  });
  return { sent, fetcher: fetcher as unknown as typeof fetch };
};
const ollamaCall = (name: string, args: object) => ({ role: 'assistant', content: '', tool_calls: [{ function: { name, arguments: args } }] });
const openaiCall = (name: string, args: string) => ({ role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name, arguments: args } }] });

describe('a conversation with Ollama (TEST-AUTO-03)', () => {
  const ask = (fetcher: typeof fetch, run: (operation: string, args: unknown) => Promise<unknown>) => askModel({ server: server('ollama'), model: 'm', question: 'Is there a wiki?', history: [], run, fetcher });

  it('runs the operations it asks for and returns its answer', async () => {
    const { sent, fetcher } = answers('ollama', ollamaCall('search', { text: 'wiki' }), { role: 'assistant', content: 'There is one wiki.' });
    const run = vi.fn(async () => [{ title: 'Wiki' }]);
    expect(await ask(fetcher, run)).toMatchObject({ answer: 'There is one wiki.' });
    expect(run).toHaveBeenCalledWith('search', { text: 'wiki' });
    expect(sent[0]!.url).toBe('http://localhost:11434/api/chat');
    expect(sent[0]!.body.tools.map((t) => t.function.name)).toContain('propose_implementation');
    expect(sent[1]!.body.messages.at(-1)).toEqual({ role: 'tool', tool_name: 'search', content: '[{"title":"Wiki"}]' });
    // With less memory Ollama gives 4,096 tokens and drops the rest without a word: the operations alone need about that.
    expect(sent[0]!.body.options).toEqual({ num_ctx: 16384 });
  });
  it('tells the model what went wrong, so it can do better', async () => {
    const { sent, fetcher } = answers('ollama', ollamaCall('nope', {}), { role: 'assistant', content: 'Sorry.' });
    await ask(fetcher, async () => { throw new Error('Unknown operation'); });
    expect(JSON.stringify(sent[1]!.body.messages.at(-1))).toContain('Unknown operation');
  });
  it('knows what was said before', async () => {
    const { sent, fetcher } = answers('ollama', { role: 'assistant', content: 'Yes.' });
    const { history } = await ask(fetcher, vi.fn());
    await askModel({ server: server('ollama'), model: 'm', question: 'Which one?', history, run: vi.fn(), fetcher });
    expect(sent[1]!.body.messages.slice(1).map((m) => m.content)).toEqual(['Is there a wiki?', 'Yes.', 'Which one?']);
  });
  it('stops a model that never comes to an end', async () => {
    const { fetcher } = answers('ollama', ollamaCall('search', { text: '' }));
    await expect(ask(fetcher, async () => [])).rejects.toThrow(/steps/);
    expect(fetcher).toHaveBeenCalledTimes(10);
  });
});

describe('servers with the interface of OpenAI (TEST-LOCAL-01)', () => {
  it.each(['lmstudio', 'llamacpp', 'vllm'])('%s: arguments come as text, answers name the call', async (id) => {
    const { sent, fetcher } = answers('openai', openaiCall('search', '{"text":"wiki"}'), { role: 'assistant', content: 'One.' });
    const run = vi.fn(async () => [{ title: 'Wiki' }]);
    const { answer, history } = await askModel({ server: server(id), model: 'm', question: 'q', history: [], run, fetcher });
    expect(answer).toBe('One.');
    expect(run).toHaveBeenCalledWith('search', { text: 'wiki' });
    expect(sent[0]!.url).toBe(`${server(id).url}/v1/chat/completions`);
    expect(sent[0]!.body.options).toBeUndefined();
    expect(sent[1]!.body.messages.at(-1)).toEqual({ role: 'tool', tool_call_id: 'c1', content: '[{"title":"Wiki"}]' });
    expect(history.map((m) => m.role)).toEqual(['user', 'assistant', 'tool', 'assistant']);
  });
  it('arguments that are no JSON are told to the model, not run', async () => {
    const { sent, fetcher } = answers('openai', openaiCall('search', '{text:'), { role: 'assistant', content: 'Sorry.' });
    const run = vi.fn();
    await askModel({ server: server('lmstudio'), model: 'm', question: 'q', history: [], run, fetcher });
    expect(run).not.toHaveBeenCalled();
    expect(sent[1]!.body.messages.at(-1)!.content).toMatch(/not JSON/);
  });
  it('says which server refused, and what it said', async () => {
    const fetcher = (async () => new Response('tool choice requires --enable-auto-tool-choice', { status: 400 })) as unknown as typeof fetch;
    await expect(askModel({ server: server('vllm'), model: 'm', question: 'q', history: [], run: vi.fn(), fetcher })).rejects.toMatchObject({ code: 'model-status', params: { server: 'vLLM', status: 400, detail: expect.stringContaining('--enable-auto-tool-choice') } });
  });
  it('an answer that is none is an error, not an empty line', async () => {
    const fetcher = (async () => json({ choices: [] })) as unknown as typeof fetch;
    await expect(askModel({ server: server('vllm'), model: 'm', question: 'q', history: [], run: vi.fn(), fetcher })).rejects.toMatchObject({ code: 'model-status' });
  });
});

describe('which servers run (TEST-LOCAL-01)', () => {
  it('finds models everywhere at once, and tells a server that forbids the page from one that is not there', async () => {
    const fetcher = (async (url: string, init?: RequestInit) => {
      if (url === 'http://localhost:11434/api/tags') return json({ models: [{ name: 'qwen3:8b' }] });
      if (url === 'http://localhost:9931/v1/models') return json({ data: [{ id: 'gemma' }] });
      // The browser hides an answer without permission; without asking to read it, it comes through.
      if (url.startsWith('http://localhost:1234') && init?.mode === 'no-cors') return new Response();
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    expect((await findServers(fetcher)).map(({ server: s, state, models }) => [s.id, state, models])).toEqual([
      ['ollama', 'ready', ['qwen3:8b']],
      ['lmstudio', 'forbidden', []],
      ['llamacpp', 'ready', ['gemma']],
      ['vllm', 'absent', []],
    ]);
  });
  it('another program on the port is no server, and one that does not answer keeps nobody waiting', async () => {
    const odd = (async () => new Response('<html>')) as unknown as typeof fetch;
    expect((await findServers(odd)).every((s) => s.state === 'absent')).toBe(true);
    const other = (async () => json({ status: 'ok' })) as unknown as typeof fetch;
    expect((await findServers(other)).every((s) => s.state === 'absent')).toBe(true);
    const silent = ((_url: string, init?: RequestInit) => new Promise((_r, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('timeout'))))) as unknown as typeof fetch;
    expect((await findServers(silent, 20)).every((s) => s.state === 'absent')).toBe(true);
  });
  it('the page may reach exactly these addresses and the companion', () => {
    const local = /connect-src ([^;]*)/.exec(readFileSync('index.html', 'utf8'))![1]!.split(' ').filter((a) => a.startsWith('http:'));
    expect(local.sort()).toEqual(['http://127.0.0.1:4747', ...SERVERS.map((s) => s.url)].sort());
  });
});
