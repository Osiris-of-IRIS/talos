// What programs may read, what they proposed, and the companion (ADR-0092). Choice and proposals are a row of their own in
// the `settings` store: a settings file from elsewhere must not open documents to a program. Every change is one transaction on
// that row, so two tabs do not lose or repeat one. Decision IDs: ADR-0092, ADR-0004, ADR-0041.
import { create } from 'zustand';
import { getDb } from '@/data/db';
import { isNewerRelease } from '@/data/releaseCheck';
import type { ResponsibleSubject } from '@/data/responsiblePlaces';
import type { OscalArtifactType } from '@/models/oscalBase';
import { logger } from '@/shared/logger';
import type { Outcome } from './outcome';

/** All documents, or the SSPs of this list and what belongs to them. */
export interface Sharing {
  all: boolean;
  ssps: string[];
}

export type ProposalState = 'open' | 'accepted' | 'rejected' | 'outdated' | 'failed';
interface Common {
  id: string;
  /** The call that proposed it. The results of one call become one document with this uuid. */
  run: string;
  /** ISO time. */
  created: string;
  /** Who proposed, as the program calls itself. */
  source: string;
  reason: string;
  /** What it is about: the SSP, the plan or the results. */
  document: { uuid: string; title: string };
  state: ProposalState;
}
interface AboutControl extends Common {
  control: { id: string; label: string };
}
export interface Implementation {
  status?: string;
  description: string;
  /** The reason, at the status. Absent: the proposal says nothing about it. */
  remarks?: string;
}
export interface ImplementationProposal extends AboutControl {
  kind: 'implementation';
  component: { uuid: string; title: string };
  before: Implementation;
  after: Implementation;
  /** Which one, if the SSP names the control twice. */
  requirementUuid?: string;
  /** From a file that a person filled in: those of one file can be accepted at once (ADR-0109 §6). */
  fromFile?: true;
  /** TALOS has another text than when the file was saved (ADR-0109 §4). */
  conflict?: true;
}
export interface ResultProposal extends AboutControl {
  kind: 'result';
  after: Omit<Outcome, 'methods'> & { methods?: string[] };
  /** The methods of the plan, to compare with those used (ADR-0104 §6). */
  planned?: string[];
}
export interface DocumentProposal extends Common {
  kind: 'document';
  type: 'assessmentPlan' | 'planOfActionAndMilestones';
  title: string;
  /** How many controls or items it will have. */
  size: number;
}
/** What a person answered about something they are responsible for (ADR-0100 §3). */
export interface ResponsibilityProposal extends Common {
  kind: 'responsibility';
  dutyId: string;
  type: OscalArtifactType;
  subject: ResponsibleSubject;
  title: string;
  role: { id: string; title: string };
  decision: 'confirm' | 'decline' | 'other';
  person: { uuid: string; name: string };
  /** Who should be instead. */
  other?: { name: string; email?: string };
}
export type Proposal = ImplementationProposal | ResultProposal | DocumentProposal | ResponsibilityProposal;

/** The companion as it was last connected in this browser: a page cannot see whether a program is installed. */
export interface Companion {
  version: string;
  /** ISO time. */
  seen: string;
}

/** An older one lacks what TALOS can ask for now. */
export const isOutdated = (companion: Companion | null): boolean => companion !== null && isNewerRelease(__COMPANION_VERSION__, companion.version);

interface Row {
  sharing: Sharing;
  proposals: Proposal[];
  companion: Companion | null;
}
const rowOf = (stored: Partial<Row> | undefined): Row => ({ sharing: stored?.sharing ?? { all: false, ssps: [] }, proposals: stored?.proposals ?? [], companion: stored?.companion ?? null });
interface AutomationState extends Row {
  connected: boolean;
  /** Read from the store once. */
  loaded: boolean;
}

export const MAX_OPEN = 1000;
const KEEP_DECIDED = 200;

export const useAutomation = create<AutomationState>(() => ({ ...rowOf(undefined), connected: false, loaded: false }));

/** Changes the stored row. `quietly`: without showing it yet. */
async function change<T>(edit: (row: Row) => T, quietly = false): Promise<T> {
  const tx = (await getDb()).transaction('settings', 'readwrite');
  const stored = (await tx.store.get('automation')) as (Partial<Row> & { key: string }) | undefined;
  const row = rowOf(stored);
  const result = edit(row);
  const decided = row.proposals.filter((p) => p.state !== 'open');
  const forgotten = new Set(decided.slice(0, Math.max(0, decided.length - KEEP_DECIDED)));
  row.proposals = row.proposals.filter((p) => !forgotten.has(p));
  await Promise.all([tx.store.put({ key: 'automation', ...row }), tx.done]);
  if (!quietly) useAutomation.setState(row);
  return result;
}

/** Reads it again: at the start, and when another tab may have changed it. */
export async function refreshAutomation(): Promise<void> {
  const row = (await (await getDb()).get('settings', 'automation')) as Partial<Row> | undefined;
  useAutomation.setState({ ...rowOf(row), loaded: true });
}

/** Shown and in force at once, then stored: the next click builds on it. */
export function setSharing(sharing: Sharing): Promise<void> {
  useAutomation.setState({ sharing });
  return change((row) => {
    row.sharing = sharing;
  }, true);
}

export const rememberCompanion = (version: string) =>
  change((row) => {
    row.companion = { version, seen: new Date().toISOString() };
  });

/** A new result for a control takes the place of an open one of the same assessment (ADR-0104 §5). */
export const addProposals = (proposals: Proposal[]) =>
  change((row) => {
    const again = new Set(proposals.flatMap((p) => (p.kind === 'result' ? [`${p.run}|${p.control.id}`] : [])));
    row.proposals = row.proposals.filter((p) => p.kind !== 'result' || p.state !== 'open' || !again.has(`${p.run}|${p.control.id}`));
    if (row.proposals.filter((p) => p.state === 'open').length + proposals.length > MAX_OPEN) throw new Error('Too many open proposals. The user has to decide some first.');
    row.proposals.push(...proposals);
  });

/** Takes the open ones among `ids` for this tab. Until they are settled they count as failed: that is what they are if it stops now. */
export const claim = (ids: readonly string[]) =>
  change((row) => {
    const wanted = new Set(ids);
    const mine = row.proposals.filter((p) => wanted.has(p.id) && p.state === 'open');
    const before = structuredClone(mine);
    for (const p of mine) p.state = 'failed';
    return before;
  }, true);

export async function settle(ids: readonly string[], state: ProposalState): Promise<void> {
  const wanted = new Set(ids);
  await change((row) => {
    for (const p of row.proposals) if (wanted.has(p.id)) p.state = state;
  });
  logger.info('Proposals decided', ['ADR-0092'], { component: 'automation', count: ids.length, outcome: state });
}

export async function reject(ids: readonly string[]): Promise<void> {
  await settle((await claim(ids)).map((p) => p.id), 'rejected');
}
