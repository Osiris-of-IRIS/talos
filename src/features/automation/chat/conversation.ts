// A conversation with a language model (ADR-0116 §2): the model asks for operations, TALOS runs them with the same checks as for every other
// program, until there is an answer. What was said is only ever added to. Decision IDs: ADR-0116, ADR-0092, ADR-0105.
import { UserError } from '@/models/appMessage';
import { ADAPTERS, StreamError, type Api, type Call, type Usage } from './adapters';

/** Who has to be confirmed before anything is sent (ADR-0116 §4). `programs`: Claude Code, Codex and tools through the companion. */
export type Recipient = 'anthropic' | 'openrouter' | 'openai' | 'ollama-cloud' | 'programs';

const NAME: Record<Recipient, string> = { anthropic: 'Anthropic', openrouter: 'OpenRouter', openai: 'OpenAI', 'ollama-cloud': 'Ollama Cloud', programs: '' };
export const recipientName = (who: Recipient): string => NAME[who];

export interface ChatModel {
  key: string;
  /** Id of the server or provider. */
  source: string;
  sourceName: string;
  id: string;
  name: string;
  api: Api;
  /** null: it runs on this computer. */
  consent: Recipient | null;
  send: (body: object, signal: AbortSignal) => Promise<Response>;
  /** The key of the provider: only to keep it out of messages. */
  secret?: string;
}

interface Question {
  model: ChatModel;
  question: string;
  /** Of the same model: each interface has its own form. */
  history: readonly object[];
  run: (operation: string, args: unknown) => Promise<unknown>;
  signal: AbortSignal;
  onText: (text: string) => void;
  onOperation: (name: string, result?: unknown) => void;
}
export interface Answer {
  history: object[];
  usage: Usage;
  /** It reached the greatest length. */
  cutOff: boolean;
  /** The model ended without a word, for example as its thoughts took all the room. */
  silent: boolean;
}

const MAX_STEPS = 10;

/** What a refusal says: JSON of a provider, or plain text. */
function detailOf(text: string): string {
  try {
    const { error } = JSON.parse(text) as { error?: string | { message?: string } };
    return (typeof error === 'string' ? error : error?.message) ?? text;
  } catch {
    return text;
  }
}

/** Throws what the user can do something about. */
export async function checked(response: Response, { sourceName: server, secret }: Pick<ChatModel, 'sourceName' | 'secret'>): Promise<Response> {
  if (response.ok) return response;
  const { status } = response;
  if (secret && (status === 401 || status === 403)) throw new UserError('model-key', { server }, `${server} does not accept the key (${status}).`);
  if (status === 429 || status === 529) throw new UserError('model-busy', { server }, `${server} answers ${status}.`);
  const said = detailOf(await response.text().catch(() => ''));
  const detail = (secret ? said.replaceAll(secret, '…') : said).slice(0, 300);
  throw new UserError('model-status', { server, status, detail }, `${server} answers ${status}: ${detail}`);
}

/** A failure on the way, in words; stopping stays what it is. */
export function inWords(error: unknown, server: string, signal: AbortSignal | undefined, code: 'model-unreachable' | 'model-broken-off'): unknown {
  if (signal?.aborted) return new DOMException('Stopped', 'AbortError');
  if (error instanceof UserError) return error;
  return new UserError(code, { server }, `${server}: ${error instanceof Error ? error.message : String(error)}`);
}

function argumentsOf({ args }: Call): unknown {
  if (typeof args !== 'string') return args;
  try {
    return JSON.parse(args || '{}');
  } catch {
    throw new Error('The arguments are not JSON.');
  }
}

export async function converse({ model, question, history, run, signal, onText, onOperation }: Question): Promise<Answer> {
  const adapter = ADAPTERS[model.api];
  const messages: object[] = [...history, adapter.question(question)];
  const usage: Usage = { input: 0, output: 0 };
  let silent = true;
  const hear = (text: string) => {
    if (text.trim()) silent = false;
    onText(text);
  };
  for (let step = 0; step < MAX_STEPS; step++) {
    signal.throwIfAborted();
    const response = await model.send(adapter.body({ source: model.source, id: model.id }, messages), signal).catch((e: unknown) => {
      throw inWords(e, model.sourceName, signal, 'model-unreachable');
    });
    await checked(response, model);
    const turn = await adapter.read(response, hear).catch((e: unknown) => {
      if (!(e instanceof StreamError) || signal.aborted) throw inWords(e, model.sourceName, signal, 'model-broken-off');
      throw new UserError('model-status', { server: model.sourceName, status: response.status, detail: e.message.slice(0, 300) }, `${model.sourceName}: ${e.message}`);
    });
    if (turn.end === 'refused') throw new UserError('model-refused', { server: model.sourceName }, `${model.sourceName} declined.`);
    // Half a call must not be run.
    if (turn.end === 'broken-off' || (turn.end === 'too-long' && turn.calls.length > 0)) throw inWords(new Error('The answer broke off.'), model.sourceName, signal, 'model-broken-off');
    usage.input += turn.usage.input;
    usage.output += turn.usage.output;
    messages.push(...turn.messages);
    if (turn.calls.length === 0) return { history: messages, usage, cutOff: turn.end === 'too-long', silent };
    const results = [];
    for (const call of turn.calls) {
      signal.throwIfAborted();
      onOperation(call.name);
      try {
        const result = await run(call.name, argumentsOf(call));
        onOperation(call.name, result);
        results.push({ call, content: JSON.stringify(result) ?? 'null', failed: false });
      } catch (error) {
        results.push({ call, content: `Error: ${error instanceof Error ? error.message : String(error)}`, failed: true });
      }
    }
    messages.push(...adapter.results(results));
  }
  throw new UserError('model-no-answer', { count: MAX_STEPS }, `No answer after ${MAX_STEPS} steps.`);
}
