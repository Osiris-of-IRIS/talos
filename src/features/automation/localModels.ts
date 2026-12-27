// Finds language models on this computer, straight from the page (ADR-0092 §3, ADR-0105): Ollama, and servers with the interface of OpenAI.
// The conversation with them is in `chat/`. Decision IDs: ADR-0092, ADR-0105, ADR-0116.

export interface LocalServer {
  id: 'ollama' | 'lmstudio' | 'llamacpp' | 'vllm';
  name: string;
  /** Its usual address. The CSP in index.html allows these and no others. */
  url: string;
  api: 'ollama' | 'openai';
}
export const SERVERS: readonly LocalServer[] = [
  { id: 'ollama', name: 'Ollama', url: 'http://localhost:11434', api: 'ollama' },
  { id: 'lmstudio', name: 'LM Studio', url: 'http://localhost:1234', api: 'openai' },
  { id: 'llamacpp', name: 'llama.cpp', url: 'http://localhost:9931', api: 'openai' },
  { id: 'vllm', name: 'vLLM', url: 'http://localhost:8000', api: 'openai' },
];

/** `forbidden`: it runs, but does not allow this page. */
export interface FoundServer {
  server: LocalServer;
  state: 'ready' | 'forbidden' | 'absent';
  /** `cloud`: Ollama runs it at a provider. */
  models: { name: string; cloud: boolean }[];
}

const FIND_WITHIN_MS = 3000;

async function look(server: LocalServer, fetcher: typeof fetch, within: number): Promise<FoundServer> {
  const url = `${server.url}${server.api === 'ollama' ? '/api/tags' : '/v1/models'}`;
  const ask = (init?: RequestInit) => fetcher(url, { ...init, signal: AbortSignal.timeout(within) });
  const found = (state: FoundServer['state'], models: FoundServer['models'] = []): FoundServer => ({ server, state, models });
  let response: Response;
  try {
    response = await ask();
  } catch {
    // A page cannot read why. A request that does not want to read the answer succeeds if somebody is there.
    return ask({ mode: 'no-cors' }).then(() => found('forbidden'), () => found('absent'));
  }
  try {
    const { models, data } = (await response.json()) as { models?: { name: string; remote_host?: string }[]; data?: { id: string }[] };
    const names = server.api === 'ollama' ? models?.map((m) => ({ name: m.name, cloud: Boolean(m.remote_host) || /[:-]cloud$/.test(m.name) })) : data?.map((m) => ({ name: m.id, cloud: false }));
    return names ? found('ready', names) : found('absent');
  } catch {
    return found('absent');
  }
}

/** All at once. */
export const findServers = (fetcher: typeof fetch = fetch, within = FIND_WITHIN_MS): Promise<FoundServer[]> => Promise.all(SERVERS.map((s) => look(s, fetcher, within)));
