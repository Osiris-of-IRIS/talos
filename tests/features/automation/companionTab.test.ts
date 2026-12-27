/**
 * The tab's side of the companion (ADR-0092): it answers nobody who does not prove to know the code. Another program may sit on the
 * port. Decision IDs: ADR-0001, ADR-0092. Covers TEST-AUTO-04.
 */
import { createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { CompanionLink } from '@/features/automation/chat/providers';
import { SERVERS } from '@/features/automation/localModels';
import { serveCompanion } from '@/features/automation/companion';

const CODE = 'aaaaa-bbbbb-ccccc-ddddd';
const sign = (key: string, text: string) => createHmac('sha256', key).update(text).digest('hex');

/** A program on the port: how it proves itself, and what it then asks. */
function program(proofFor: (nonce: string, challenge: string) => string, asks: object[] = []) {
  const got: { path: string; init: RequestInit }[] = [];
  const fetcher = vi.fn(async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    got.push({ path, init });
    if (path === '/tab/hello') {
      const { nonce } = JSON.parse(init.body as string) as { nonce: string };
      return Response.json({ protocol: 1, challenge: 'c1', proof: proofFor(nonce, 'c1') });
    }
    if (path === '/tab/requests') return new Response(asks.map((a) => `${JSON.stringify(a)}\n`).join(''));
    return new Response(null, { status: 204 });
  });
  return { got, fetcher: fetcher as unknown as typeof fetch };
}
const onConnected = vi.fn();
const serve = (fetcher: typeof fetch, run = vi.fn(async () => 'secret' as unknown)) => ({
  run,
  done: serveCompanion({ code: ` ${CODE.toUpperCase()} `, signal: new AbortController().signal, run, onConnected, fetcher }),
});
const honest = (nonce: string, challenge: string) => sign(CODE, `companion:4747:${nonce}:${challenge}`);

describe('serveCompanion', () => {
  it('answers the companion that knows the code, and never says the code', async () => {
    const { got, fetcher } = program(honest, [{ connected: true, version: '1.2.0' }, { id: '1', operation: 'search', args: { text: '' }, client: 'claude-code 2.1' }, { beat: true }]);
    const { run, done } = serve(fetcher);
    await done;
    expect(onConnected).toHaveBeenCalledWith('1.2.0', expect.anything());
    await vi.waitFor(() => expect(got.at(-1)!.path).toBe('/tab/responses'));
    expect(run).toHaveBeenCalledWith('search', { text: '' }, 'claude-code 2.1');
    expect(JSON.parse(got.at(-1)!.init.body as string)).toEqual({ id: '1', result: 'secret' });
    expect(JSON.stringify(got).toLowerCase()).not.toContain(CODE);
  });
  it('takes one that does not say its version for the oldest', async () => {
    onConnected.mockClear();
    await serve(program(honest, [{ connected: true }]).fetcher).done;
    expect(onConnected).toHaveBeenCalledWith('0.0.0', expect.anything());
  });
  it.each([
    ['one that does not know it', () => 'nope'],
    ['one that sends back what it was sent', (nonce: string) => nonce],
    ['one that passes on the proof of the real companion on another port', (n: string, c: string) => sign(CODE, `companion:4748:${n}:${c}`)],
  ])('refuses %s, and asks it nothing more', async (_name, proof) => {
    const { got, fetcher } = program(proof, [{ id: '1', operation: 'search', args: {} }]);
    const { run, done } = serve(fetcher);
    await expect(done).rejects.toMatchObject({ reason: 'code' });
    expect(run).not.toHaveBeenCalled();
    expect(got.map((g) => g.path)).toEqual(['/tab/hello']);
  });
  it('reaches models on this computer through it, with its own proof and without a key (ADR-0116 §3)', async () => {
    const { got, fetcher } = program(honest, [{ connected: true, version: '1.3.0' }]);
    onConnected.mockClear();
    await serve(fetcher).done;
    const link = onConnected.mock.calls[0]![1] as CompanionLink;
    await link.chat(SERVERS[0]!)({ model: 'm' }, new AbortController().signal);
    const { path, init } = got.at(-1)!;
    expect([path, init.method, init.body]).toEqual(['/tab/chat/ollama', 'POST', '{"model":"m"}']);
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${sign(CODE, `tab:4747:${(JSON.parse(got[0]!.init.body as string) as { nonce: string }).nonce}:c1`)}`);
    // An older one does not know the way: the page then asks itself.
    const old = (async (url: string, i: RequestInit) => (url.endsWith('/tab/models') ? Response.json({ error: 'Not found.' }, { status: 404 }) : fetcher(url, i))) as unknown as typeof fetch;
    onConnected.mockClear();
    await serve(old).done;
    await expect((onConnected.mock.calls[0]![1] as CompanionLink).models()).rejects.toThrow('404');
  });
  it('tells apart: nobody there, another tab, another version', async () => {
    await expect(serve((async () => { throw new TypeError('Failed to fetch'); }) as unknown as typeof fetch).done).rejects.toMatchObject({ reason: 'unreachable' });
    const busy = program(honest);
    const fetcher = (async (url: string, init: RequestInit) => (url.endsWith('/requests') ? Response.json({ error: 'x' }, { status: 409 }) : busy.fetcher(url, init))) as unknown as typeof fetch;
    await expect(serve(fetcher).done).rejects.toMatchObject({ reason: 'busy' });
    await expect(serve((async () => Response.json({ protocol: 2 })) as unknown as typeof fetch).done).rejects.toMatchObject({ reason: 'version' });
  });
});
