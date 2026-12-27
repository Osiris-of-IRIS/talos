/**
 * Language models on this computer (ADR-0092 §3, ADR-0105): TALOS finds the servers that run, and says which one does not allow the page. The
 * conversation is tested in chat.test.ts. Covers TEST-LOCAL-01.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { findServers, SERVERS } from '@/features/automation/localModels';

// adr_refs: ["ADR-0001", "ADR-0092", "ADR-0105"]
const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status });

describe('which servers run (TEST-LOCAL-01)', () => {
  it('finds models everywhere at once, and tells a server that forbids the page from one that is not there', async () => {
    const fetcher = (async (url: string, init?: RequestInit) => {
      if (url === 'http://localhost:11434/api/tags') return json({ models: [{ name: 'qwen3:8b' }] });
      if (url === 'http://localhost:9931/v1/models') return json({ data: [{ id: 'gemma' }] });
      // The browser hides an answer without permission; without asking to read it, it comes through.
      if (url.startsWith('http://localhost:1234') && init?.mode === 'no-cors') return new Response();
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    expect((await findServers(fetcher)).map(({ server: s, state, models }) => [s.id, state, models.map((m) => m.name)])).toEqual([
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
