// The chat of this tab (ADR-0116): which models there are, who the user confirmed, and the one conversation. In memory only, outside the pages: it
// stays on the way from page to page and is gone after a reload, as is the key of a provider, which only the `send` of its models knows.
// Decision IDs: ADR-0116, ADR-0092.
import { create } from 'zustand';
import type { AppMessage } from '@/models/appMessage';
import { UserError } from '@/models/appMessage';
import { logger } from '@/shared/logger';
import { OPERATIONS, runOperation } from '../operations';
import { useAutomation } from '../store';
import type { Usage } from './adapters';
import { converse, type ChatModel, type Recipient } from './conversation';

/** The document of the page, if the model may read it. */
export interface OpenDocument {
  type: string;
  uuid: string;
  title: string;
}
export interface ChatTurn {
  role: 'user' | 'model';
  text: string;
  /** Of the model. */
  name: string;
  /** How many changes it proposed. */
  proposed?: number;
  cutOff?: true;
  /** It speaks of a proposal, or tried to make one, and none came about. */
  noProposal?: true;
}

interface Conversation {
  turns: ChatTurn[];
  usage: Usage;
  problem: AppMessage | null;
  /** Proposed by a question that then failed: still there, and asking again proposes it twice. */
  proposed: number;
  busy: boolean;
  /** Reading or proposing, while it does. */
  activity: 'read' | 'propose' | null;
}
interface ChatState extends Conversation {
  /** What is typed and not asked yet, also a question that got no answer. Outside the panel, as that closes on the way to a page. */
  draft: string;
  models: ChatModel[];
  chosen: string | null;
  confirmed: ReadonlySet<Recipient>;
}

const EMPTY: Conversation = { turns: [], usage: { input: 0, output: 0 }, problem: null, proposed: 0, busy: false, activity: null };
export const useChat = create<ChatState>(() => ({ ...EMPTY, draft: '', models: [], chosen: null, confirmed: new Set<Recipient>() }));

/** As the model gets it: only ever added to. */
let history: object[] = [];
/** The document it takes for the open one. */
let told = '';
let current: AbortController | null = null;

export const isConfirmed = (who: Recipient): boolean => useChat.getState().confirmed.has(who);
/** For this visit: a reload asks again, as it also forgets key and code. */
export function confirmRecipient(who: Recipient): void {
  useChat.setState((s) => ({ confirmed: new Set([...s.confirmed, who]) }));
  logger.info('Recipient confirmed', ['ADR-0116'], { event: 'chat_recipient_confirmed', component: 'chat', recipient: who });
}
/** The last line of defence; the pages ask the user before they come here. */
export function requireConfirmed(who: Recipient | null): void {
  if (who && !isConfirmed(who)) throw new Error(`The user did not confirm ${who}.`);
}

const modelOf = ({ models, chosen }: Pick<ChatState, 'models' | 'chosen'>) => models.find((m) => m.key === chosen);
export const currentModel = (): ChatModel | undefined => modelOf(useChat.getState());
export const useCurrentModel = (): ChatModel | undefined => useChat(modelOf);

export function stop(): void {
  current?.abort();
}
export function restart(): void {
  stop();
  current = null;
  history = [];
  told = '';
  useChat.setState(EMPTY);
}
/** Another one begins anew: it did not say what stands there. */
export function chooseModel(key: string): void {
  if (key === useChat.getState().chosen) return;
  restart();
  useChat.setState({ chosen: key });
}
/** Takes the place of what this server or provider had. The chosen one stays, also if it is away for a while. */
export function offerModels(source: string, models: ChatModel[]): void {
  useChat.setState((s) => ({ models: [...s.models.filter((m) => m.source !== source), ...models] }));
  if (!useChat.getState().chosen && models[0]) chooseModel(models[0].key);
}
export function disconnect(source: string): void {
  const chosen = currentModel()?.source === source;
  offerModels(source, []);
  if (!chosen) return;
  restart();
  useChat.setState((s) => ({ chosen: s.models[0]?.key ?? null }));
}

/** In both languages of TALOS. What is said then is true in any case: this answer brought none. */
const SPEAKS_OF_PROPOSAL = /vorschl[aä]g|vorgeschlagen|propos/i;
const isWrite = new Map(OPERATIONS.map((o) => [o.name, o.write]));

/** Resolves when there is an answer, a problem to show, or the user stopped it. */
export async function ask(question: string, document: OpenDocument | null): Promise<void> {
  const model = currentModel();
  if (!model || useChat.getState().busy) return;
  requireConfirmed(model.consent);
  const mine = new AbortController();
  current = mine;
  const before = useChat.getState().turns;
  const answer: ChatTurn = { role: 'model', text: '', name: model.name };
  /** Of a conversation that is over, nothing is shown. */
  const show = (change: Partial<Conversation>) => current === mine && useChat.setState(change);
  const showAnswer = () => show({ turns: [...before, { role: 'user', text: question, name: '' }, { ...answer }] });
  show({ busy: true, problem: null, proposed: 0 });
  useChat.setState({ draft: '' });
  showAnswer();
  const started = Date.now();
  const about =
    (document?.uuid ?? '') === told
      ? ''
      : document
        ? `The user has this document open in TALOS: ${JSON.stringify(document)}\n\n`
        : 'The user no longer has that document open, and you do not know what is open now. If the question is about "this", ask which document is meant.\n\n';
  let outcome = 'ok';
  let newPart = false;
  let tried = false;
  try {
    const { history: next, usage, cutOff, silent } = await converse({
      model,
      question: about + question,
      history,
      signal: mine.signal,
      // What may be read is looked up each time, as the user can change it.
      run: (name, args) => runOperation(name, args, `${model.sourceName} ${model.name}`, useAutomation.getState().sharing),
      onText: (text) => {
        answer.text += newPart && answer.text ? `\n\n${text}` : text;
        newPart = false;
        showAnswer();
      },
      onOperation: (name, result) => {
        newPart = true;
        tried ||= isWrite.get(name) ?? false;
        const proposed = (result as { proposed?: unknown } | undefined)?.proposed;
        if (typeof proposed === 'number' && proposed > 0) answer.proposed = (answer.proposed ?? 0) + proposed;
        show({ activity: result === undefined ? (isWrite.get(name) ? 'propose' : 'read') : null });
        showAnswer();
      },
    });
    if (current !== mine) return;
    if (silent && !answer.proposed) throw new UserError('model-empty', { server: model.sourceName }, `${model.sourceName} ended without an answer.`);
    history = next;
    told = document?.uuid ?? '';
    if (cutOff) answer.cutOff = true;
    if (!answer.proposed && (tried || SPEAKS_OF_PROPOSAL.test(answer.text))) answer.noProposal = true;
    showAnswer();
    useChat.setState((s) => ({ usage: { input: s.usage.input + usage.input, output: s.usage.output + usage.output } }));
  } catch (error) {
    const stopped = mine.signal.aborted;
    outcome = stopped ? 'stopped' : error instanceof UserError ? error.code : 'error';
    // The model never heard of it, so the page does not show it as said. Proposals stay where they are.
    if (current === mine) useChat.setState((s) => ({ draft: s.draft || question }));
    show({ turns: before, proposed: answer.proposed ?? 0, problem: stopped ? null : error instanceof UserError ? { code: error.code, params: error.params } : { code: 'model-broken-off', params: { server: model.sourceName } } });
  } finally {
    show({ busy: false, activity: null });
    logger.info('Question to a model', ['ADR-0116'], { event: 'chat_question', component: 'chat', source: model.source, outcome, duration_ms: Date.now() - started });
  }
}

export function _resetChatForTests(): void {
  restart();
  useChat.setState({ draft: '', models: [], chosen: null, confirmed: new Set() });
}
