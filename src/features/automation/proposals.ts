// Changes a program proposed, and what the user decided (prototype, ADR-0092). Kept for this visit only. Nothing here is written
// before `accept`, and `accept` refuses when the document is no longer as it was when the change was proposed.
// Decision IDs: ADR-0092, ADR-0072.
import { create } from 'zustand';
import { ArtifactRepository } from '@/data/artifactRepository';
import { createAssessmentResults, withResultRow } from '@/data/assessmentResultsGeneration';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { AssessmentResults } from '@/models/assessmentResults';
import { setImplementationStatus, type ImplementationStatus } from '@/models/implementationStatus';
import type { SystemSecurityPlan } from '@/models/ssp';
import { logger } from '@/shared/logger';

interface Common {
  id: string;
  /** Who proposed: the client, as TALOS knows it, not as it calls itself. */
  source: string;
  reason: string;
  document: { uuid: string; title: string };
  control: { id: string; label: string };
  state: 'open' | 'accepted' | 'rejected' | 'outdated' | 'failed';
}
export interface Implementation {
  status?: string;
  description: string;
}
export interface ImplementationProposal extends Common {
  kind: 'implementation';
  component: { uuid: string; title: string };
  before: Implementation;
  after: Implementation;
}
export interface ResultProposal extends Common {
  kind: 'result';
  /** The results of one call go into one new document: an assessment of its own. */
  run: string;
  after: { state: 'satisfied' | 'not-satisfied'; evidence: string; date: string };
}
export type Proposal = ImplementationProposal | ResultProposal;

export const useProposals = create<{ proposals: Proposal[] }>(() => ({ proposals: [] }));

const setState = (id: string, state: Proposal['state']) => useProposals.setState((s) => ({ proposals: s.proposals.map((p) => (p.id === id ? { ...p, state } : p)) }));

async function applyImplementation(p: ImplementationProposal): Promise<boolean> {
  const repository = ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');
  const record = await repository.get(p.document.uuid);
  const next = structuredClone(record?.artifact);
  const by = next?.controlImplementation.implementedRequirements.find((r) => r.controlId === p.control.id)?.byComponents?.find((b) => b.componentUuid === p.component.uuid);
  if (!next || !by || by.description !== p.before.description || by.implementationStatus?.state !== p.before.status) return false;
  by.description = p.after.description;
  if (p.after.status !== p.before.status) Object.assign(by, setImplementationStatus(by, p.after.status as ImplementationStatus));
  await repository.update(p.document.uuid, next);
  return true;
}

async function applyResult(p: ResultProposal): Promise<boolean> {
  const repository = ArtifactRepository.forType<AssessmentResults>('assessmentResults');
  const plan = await ArtifactRepository.forType<AssessmentPlan>('assessmentPlan').get(p.document.uuid);
  if (!plan) return false;
  const existing = await repository.get(p.run);
  const results = existing?.artifact ?? createAssessmentResults({ plan, title: `${p.document.title} – ${p.reason}`, start: `${p.after.date}T00:00:00Z` });
  const next = withResultRow(results, p.control.id, { state: p.after.state, evidence: `${p.after.evidence} (${p.reason})`, evidenceHref: '', date: p.after.date, title: p.control.label });
  if (existing) await repository.update(p.run, next);
  else await repository.create({ uuid: p.run, type: 'assessmentResults', origin: 'user', artifact: next });
  return true;
}

/** One after the other: many proposals change the same document. */
let queue: Promise<void> = Promise.resolve();

export function accept(id: string): Promise<void> {
  queue = queue.then(async () => {
    const p = useProposals.getState().proposals.find((x) => x.id === id);
    if (p?.state !== 'open') return;
    try {
      const applied = await (p.kind === 'implementation' ? applyImplementation(p) : applyResult(p));
      setState(id, applied ? 'accepted' : 'outdated');
      logger.info('Proposal decided', ['ADR-0092'], { source: p.source, kind: p.kind, outcome: applied ? 'accepted' : 'outdated' });
    } catch (error) {
      setState(id, 'failed');
      logger.error('Proposal could not be applied', ['ADR-0092'], { kind: p.kind, error: String(error) });
    }
  });
  return queue;
}

export function reject(id: string): void {
  const p = useProposals.getState().proposals.find((x) => x.id === id);
  if (p?.state !== 'open') return;
  setState(id, 'rejected');
  logger.info('Proposal decided', ['ADR-0092'], { source: p.source, kind: p.kind, outcome: 'rejected' });
}
