/** The conversation with a local Ollama (prototype, ADR-0092): tools are run by TALOS, and it ends. Covers TEST-AUTO-03. */
import { describe, expect, it, vi } from 'vitest';
import { askOllama } from '@/features/automation/ollama';

// adr_refs: ["ADR-0001", "ADR-0092"]
const answers = (...messages: object[]) => {
  const sent: { url: string; body: { messages: unknown[]; tools: { function: { name: string } }[] } }[] = [];
  let i = 0;
  const fetcher = vi.fn(async (url: string, init: RequestInit) => {
    sent.push({ url, body: JSON.parse(init.body as string) });
    return new Response(JSON.stringify({ message: messages[Math.min(i++, messages.length - 1)] }));
  });
  return { sent, fetcher: fetcher as unknown as typeof fetch };
};
const call = (name: string, args: object) => ({ role: 'assistant', content: '', tool_calls: [{ function: { name, arguments: args } }] });

describe('askOllama', () => {
  it('runs the tools it asks for and returns its answer', async () => {
    const { sent, fetcher } = answers(call('search', { text: 'wiki' }), { role: 'assistant', content: 'There is one wiki.' });
    const run = vi.fn(async () => [{ title: 'Wiki' }]);
    expect(await askOllama({ model: 'm', question: 'Is there a wiki?', history: [], run, fetcher })).toMatchObject({ answer: 'There is one wiki.' });
    expect(run).toHaveBeenCalledWith('search', { text: 'wiki' });
    expect(sent[0]!.url).toBe('http://localhost:11434/api/chat');
    expect(sent[0]!.body.tools.map((t) => t.function.name)).toContain('propose_implementation');
    expect(sent[1]!.body.messages.at(-1)).toEqual({ role: 'tool', tool_name: 'search', content: '[{"title":"Wiki"}]' });
  });
  it('tells the model what went wrong, so it can do better', async () => {
    const { sent, fetcher } = answers(call('nope', {}), { role: 'assistant', content: 'Sorry.' });
    await askOllama({ model: 'm', question: 'q', history: [], run: async () => { throw new Error('Unknown operation'); }, fetcher });
    expect(JSON.stringify(sent[1]!.body.messages.at(-1))).toContain('Unknown operation');
  });
  it('stops a model that never comes to an end', async () => {
    const { fetcher } = answers(call('search', { text: '' }));
    await expect(askOllama({ model: 'm', question: 'q', history: [], run: async () => [], fetcher })).rejects.toThrow(/steps/);
    expect(fetcher).toHaveBeenCalledTimes(10);
  });
});
