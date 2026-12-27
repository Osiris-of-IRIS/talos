// Where the models are (ADR-0116 §1, §3): providers with a key of the user, and servers on this computer, asked by the page or through the companion.
// Everything a provider gets goes through here, after the user confirmed it. Decision IDs: ADR-0116, ADR-0105, ADR-0092.
import { UserError } from '@/models/appMessage';
import { findServers, SERVERS, type FoundServer, type LocalServer } from '../localModels';
import type { Api } from './adapters';
import { checked, inWords, type ChatModel } from './conversation';
import { chooseModel, offerModels, requireConfirmed, useChat } from './store';

export type ProviderId = 'anthropic' | 'openrouter' | 'openai';
interface Listed {
  id: string;
  name?: string;
  display_name?: string;
  created?: number;
  supported_parameters?: string[];
}
interface Provider {
  id: ProviderId;
  name: string;
  api: Api;
  /** Its addresses. The CSP in index.html allows these hosts and no others. */
  models: string;
  chat: string;
  /** Its list is open to all, so it does not tell whether a key is good; this does. */
  check?: string;
  /** Where one gets a key. */
  keys: string;
  headers: (key: string) => Record<string, string>;
  fits: (model: Listed) => boolean;
}
const bearer = (key: string) => ({ Authorization: `Bearer ${key}` });

export const PROVIDERS: readonly Provider[] = [
  {
    id: 'anthropic',
    name: 'Anthropic',
    api: 'anthropic',
    models: 'https://api.anthropic.com/v1/models?limit=1000',
    chat: 'https://api.anthropic.com/v1/messages',
    keys: 'https://platform.claude.com/settings/keys',
    headers: (key) => ({ 'x-api-key': key, 'anthropic-version': '2026-10-21', 'anthropic-beta': 'server-side-fallback-2026-07-01', 'anthropic-dangerous-direct-browser-access': 'true' }),
    fits: () => true,
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    api: 'openai',
    models: 'https://openrouter.ai/api/v1/models',
    chat: 'https://openrouter.ai/api/v1/chat/completions',
    check: 'https://openrouter.ai/api/v1/key',
    keys: 'https://openrouter.ai/settings/keys',
    headers: bearer,
    fits: (m) => m.supported_parameters?.includes('tools') ?? false,
  },
  {
    id: 'openai',
    name: 'OpenAI',
    api: 'responses',
    models: 'https://api.openai.com/v1/models',
    chat: 'https://api.openai.com/v1/responses',
    keys: 'https://platform.openai.com/api-keys',
    headers: bearer,
    // Its list says nothing about what a model can do.
    fits: ({ id }) => /^(gpt-[4-9]|o\d)/.test(id) && !/audio|realtime|image|tts|transcribe|search|instruct|chat|^o1-(mini|preview)/.test(id),
  },
];
const PREFERRED = ['claude-opus-5-6', 'anthropic/claude-opus-5.6'];
/** Of OpenAI the newest without an addition: "pro" is the dearest, "mini" the weakest. */
const PLAIN_GPT = /^gpt-\d+(\.\d+)?$/;
export const preferred = <T extends { id: string }>(models: readonly T[]): T | undefined => models.find((m) => PREFERRED.includes(m.id)) ?? models.find((m) => PLAIN_GPT.test(m.id)) ?? models[0];

const post = (url: string, headers: Record<string, string>) => (body: object, signal: AbortSignal) =>
  fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal });

/** Lists its models, which also shows that the key is good. The key stays in the functions made here. */
export async function connectProvider(id: ProviderId, key: string): Promise<void> {
  requireConfirmed(id);
  const { name, api, models: list, chat, check, headers, fits } = PROVIDERS.find((p) => p.id === id)!;
  const own = headers(key);
  const look = async (url: string) => {
    const response = await fetch(url, { headers: own }).catch((e: unknown) => {
      throw inWords(e, name, undefined, 'model-unreachable');
    });
    return checked(response, { sourceName: name, secret: key });
  };
  if (check) await look(check);
  const { data } = (await (await look(list)).json()) as { data: Listed[] };
  const models = data
    .filter(fits)
    .sort((a, b) => (id === 'openai' ? (b.created ?? 0) - (a.created ?? 0) : 0))
    .map((m): ChatModel => ({ key: `${id}|${m.id}`, source: id, sourceName: name, id: m.id, name: m.display_name ?? m.name ?? m.id, api, consent: id, secret: key, send: post(chat, own) }));
  const first = preferred(models);
  if (!first) throw new UserError('model-none', { server: name }, `${name} offers no model.`);
  offerModels(id, models);
  // A conversation that is going on stays with its model.
  if (useChat.getState().turns.length === 0) chooseModel(first.key);
}

type Send = (server: LocalServer) => ChatModel['send'];
const offerLocal = (server: LocalServer, models: FoundServer['models'], send: Send) =>
  offerModels(
    server.id,
    models.map(({ name, cloud }) => ({ key: `${server.id}|${name}`, source: server.id, sourceName: server.name, id: name, name, api: server.api, consent: cloud ? 'ollama-cloud' : null, send: send(server) })),
  );

/** What the companion can do for the chat; it needs version 1.3. */
export interface CompanionLink {
  models: () => Promise<{ id: string; models: FoundServer['models'] }[]>;
  chat: Send;
}
let link: CompanionLink | null = null;

/** Asks through the companion if it is connected: servers answer it, and need no setting for web pages. Else the page asks itself. */
export async function findLocalModels(): Promise<FoundServer[]> {
  const through = link;
  const found = through && (await through.models().catch(() => null));
  if (!found) {
    const servers = await findServers();
    for (const { server, models } of servers) offerLocal(server, models, ({ url, api }) => post(`${url}${api === 'ollama' ? '/api/chat' : '/v1/chat/completions'}`, {}));
    return servers;
  }
  return SERVERS.map((server): FoundServer => {
    const its = found.find((f) => f.id === server.id);
    offerLocal(server, its?.models ?? [], through.chat);
    return { server, state: its ? 'ready' : 'absent', models: its?.models ?? [] };
  });
}

/** Connected: looks at once, so that its models are there. null: gone, and so are they. */
export async function setCompanionLink(next: CompanionLink | null): Promise<void> {
  const had = link;
  link = next;
  if (next) await findLocalModels();
  else if (had) for (const { id } of SERVERS) offerModels(id, []);
}
