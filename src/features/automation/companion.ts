// The connection of this tab to the local companion (ADR-0092): the tab asks for work and answers, as nobody can call a web page. First
// both sides prove that they know the code: another program may sit on the port. Decision IDs: ADR-0092.

import type { CompanionLink } from './chat/providers';

/** Fixed: the content security policy allows this one address. */
const PORT = 4747;
const ADDRESS = `http://127.0.0.1:${PORT}`;
const PROTOCOL = 1;

/** Chrome's Local Network Access: names the address space, so that an https page may ask the user for it. Others ignore it. */
type LocalRequest = RequestInit & { targetAddressSpace?: 'loopback' };

export class CompanionError extends Error {
  constructor(readonly reason: 'unreachable' | 'code' | 'busy' | 'version') {
    super(reason);
  }
}

export interface CompanionOptions {
  code: string;
  signal: AbortSignal;
  /** Does what a program asks. `client`: as it calls itself. */
  run: (operation: string, args: unknown, client: string) => Promise<unknown>;
  /** `version`: of the companion. */
  onConnected: (version: string, link: CompanionLink) => void;
  fetcher?: typeof fetch;
}

interface Request {
  id: string;
  operation: string;
  args: unknown;
  client: string;
}

async function signer(code: string) {
  const bytes = (text: string) => new TextEncoder().encode(text);
  const key = await crypto.subtle.importKey('raw', bytes(code), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return async (text: string) => Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', key, bytes(text))), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Runs until the connection ends; throws a `CompanionError` when there is none. */
export async function serveCompanion({ code, signal, run, onConnected, fetcher = fetch }: CompanionOptions): Promise<void> {
  const call = (path: string, init: LocalRequest) => fetcher(`${ADDRESS}${path}`, { targetAddressSpace: 'loopback', ...init } as LocalRequest);
  const json = { 'Content-Type': 'application/json' };
  const sign = await signer(code.trim().toLowerCase());

  const nonce = crypto.randomUUID();
  const hello = await call('/tab/hello', { method: 'POST', headers: json, body: JSON.stringify({ nonce }), signal }).catch(() => {
    throw new CompanionError('unreachable');
  });
  const { protocol, challenge, proof } = (await hello.json().catch(() => ({}))) as { protocol?: number; challenge?: string; proof?: string };
  if (protocol !== PROTOCOL) throw new CompanionError('version');
  if (proof !== (await sign(`companion:${PORT}:${nonce}:${challenge}`))) throw new CompanionError('code');

  const headers = { ...json, Authorization: `Bearer ${await sign(`tab:${PORT}:${nonce}:${challenge}`)}` };
  const response = await call('/tab/requests', { headers, signal });
  if (!response.ok) throw new CompanionError(response.status === 409 ? 'busy' : 'code');

  const answer = async ({ id, operation, args, client }: Request) => {
    const body = await run(operation, args, client).then(
      (result) => ({ id, result }),
      (error: unknown) => ({ id, error: error instanceof Error ? error.message : String(error) }),
    );
    await call('/tab/responses', { method: 'POST', headers, body: JSON.stringify(body) });
  };
  /** To the models on this computer, for the chat (ADR-0116 §3). */
  const link: CompanionLink = {
    async models() {
      const found = await call('/tab/models', { headers, signal });
      if (!found.ok) throw new Error(`The companion answers ${found.status}.`); // one before 1.3 does not know it
      return ((await found.json()) as { servers: Awaited<ReturnType<CompanionLink['models']>> }).servers;
    },
    chat: (server) => (body, stop) => call(`/tab/chat/${server.id}`, { method: 'POST', headers, body: JSON.stringify(body), signal: stop }),
  };
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let rest = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    const lines = (rest + value).split('\n');
    rest = lines.pop()!;
    for (const line of lines) {
      const message = JSON.parse(line) as Partial<Request> & { connected?: boolean; version?: string };
      if (message.connected) onConnected(message.version ?? '0.0.0', link); // the first ones did not say
      // An answer nobody can take any more: the program has been told that TALOS is gone.
      if (message.id) void answer(message as Request).catch(() => undefined);
    }
  }
}
