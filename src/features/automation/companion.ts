// The connection of this tab to the local companion (prototype, ADR-0092): the tab asks for work and answers, as nobody can call a
// web page. Decision IDs: ADR-0092.
import { runOperation } from './operations';

/** Chrome's Local Network Access: names the address space, so that an https page may ask the user for it. Others ignore it. */
type LocalRequest = RequestInit & { targetAddressSpace?: 'loopback' };

export interface CompanionOptions {
  address: string;
  code: string;
  signal: AbortSignal;
  onConnected: () => void;
  onCall: (operation: string, outcome: string) => void;
}

/** Runs until the connection ends; throws why it could not be made. */
export async function serveCompanion({ address, code, signal, onConnected, onCall }: CompanionOptions): Promise<void> {
  const headers = { Authorization: `Bearer ${code.trim()}` };
  const request: LocalRequest = { headers, signal, targetAddressSpace: 'loopback' };
  const response = await fetch(`${address}/tab/requests`, request);
  if (!response.ok) throw new Error(((await response.json()) as { error: string }).error);
  onConnected();

  const answer = async ({ id, operation, args }: { id: string; operation: string; args: unknown }) => {
    const body = await runOperation(operation, args, 'companion').then(
      (result) => ({ id, result }),
      (error: unknown) => ({ id, error: error instanceof Error ? error.message : String(error) }),
    );
    onCall(operation, 'error' in body ? body.error : 'ok');
    const reply: LocalRequest = { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body), targetAddressSpace: 'loopback' };
    await fetch(`${address}/tab/responses`, reply);
  };

  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let rest = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    const lines = (rest + value).split('\n');
    rest = lines.pop()!;
    for (const line of lines) {
      const message = JSON.parse(line) as Partial<Parameters<typeof answer>[0]>;
      if (message.id) void answer(message as Parameters<typeof answer>[0]).catch((error: unknown) => onCall(message.operation!, String(error)));
    }
  }
}
