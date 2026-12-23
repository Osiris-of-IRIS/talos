// Writes what the user accepted (ADR-0092), and into the document's history where it came from. Refuses when the document is no longer
// as it was when the change was proposed. Texts in documents are not translated. Decision IDs: ADR-0092, ADR-0040, ADR-0072.
import { ArtifactRepository } from '@/data/artifactRepository';
import { generateAssessmentPlan } from '@/data/assessmentPlanGeneration';
import { createAssessmentResults, withResultRow } from '@/data/assessmentResultsGeneration';
import { gateRecord } from '@/data/complianceCheck';
import type { StoredArtifact } from '@/data/db';
import { loadUserSettings } from '@/data/userSettingsStore';
import { loadWorkspaceIndex } from '@/data/workspaceIndex';
import { createPoamsForResults } from '@/features/poams/createPoams';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { AssessmentResults } from '@/models/assessmentResults';
import type { Catalog } from '@/models/catalog';
import { setImplementationStatus, type ImplementationStatus } from '@/models/implementationStatus';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import type { Profile } from '@/models/profile';
import { withRevision } from '@/models/revision';
import type { SystemSecurityPlan } from '@/models/ssp';
import { logger } from '@/shared/logger';
import { controlFactsOf } from './facts';
import { claim, settle, type DocumentProposal, type ImplementationProposal, type Proposal, type ResultProposal } from './store';

const ssps = () => ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');
const plans = () => ArtifactRepository.forType<AssessmentPlan>('assessmentPlan');
const results = () => ArtifactRepository.forType<AssessmentResults>('assessmentResults');
const poams = () => ArtifactRepository.forType<PlanOfActionAndMilestones>('planOfActionAndMilestones');

const origin = ({ source, reason }: Proposal) => `proposed by ${source}: ${reason}`;

/** false: the document is no longer as it was. */
async function applyImplementation(p: ImplementationProposal): Promise<boolean> {
  const next = structuredClone((await ssps().get(p.document.uuid))?.artifact);
  const by = next?.controlImplementation.implementedRequirements.find((r) => r.controlId === p.control.id)?.byComponents?.find((b) => b.componentUuid === p.component.uuid);
  if (!next || !by || by.description !== p.before.description || by.implementationStatus?.state !== p.before.status) return false;
  const changes: string[] = [];
  if (p.after.status !== p.before.status) {
    Object.assign(by, setImplementationStatus(by, p.after.status as ImplementationStatus));
    changes.push(`status ${p.before.status ?? 'none'} → ${p.after.status}`);
  }
  if (p.after.description !== p.before.description) {
    by.description = p.after.description;
    changes.push('new description');
  }
  await ssps().update(p.document.uuid, next, undefined, `Change ${origin(p)}\n\n${p.control.label} (${p.component.title}): ${changes.join(', ')}`);
  return true;
}

/** Those of one call: one assessment, written at once. */
async function applyResults(all: ResultProposal[]): Promise<boolean> {
  const [first] = all as [ResultProposal];
  const plan = await plans().get(first.document.uuid);
  if (!plan || !(await gateRecord(plan, 'assessment-results-plan')).usable) return false;
  const existing = await results().get(first.run);
  const { creator, documents } = await loadUserSettings();
  const start = all.map((p) => p.after.date).sort()[0];
  let next =
    existing?.artifact ??
    createAssessmentResults({ plan, title: `${first.document.title} – ${first.reason}`, creator, versioning: documents.versioning, start: `${start}T00:00:00Z` });
  for (const { control, after } of all) next = withResultRow(next, control.id, { ...after, evidenceHref: '', title: control.label });
  const note = `${all.length} results accepted, ${origin(first)}`;
  if (existing) await results().update(first.run, next, undefined, note);
  else await results().create({ uuid: first.run, type: 'assessmentResults', origin: 'user', artifact: { ...next, metadata: withRevision(next.metadata, note) } });
  return true;
}

async function applyPlan(p: DocumentProposal): Promise<boolean> {
  const ssp = await ssps().get(p.document.uuid);
  if (!ssp || !(await gateRecord(ssp, 'assessment-plan-ssp')).usable) return false;
  const [index, catalogs, profiles, { creator, documents }] = await Promise.all([
    loadWorkspaceIndex(),
    ArtifactRepository.forType<Catalog>('catalog').getAll(),
    ArtifactRepository.forType<Profile>('profile').getAll(),
    loadUserSettings(),
  ]);
  const { plan, empty } = generateAssessmentPlan({ ssp, index, catalogs, profiles, filters: {}, keyword: p.title, title: p.title, creator, versioning: documents.versioning });
  if (empty) return false;
  await plans().create({ uuid: plan.uuid, type: 'assessmentPlan', origin: 'user', artifact: { ...plan, metadata: withRevision(plan.metadata, `Plan ${origin(p)}`) } });
  return true;
}

async function applyPoam(p: DocumentProposal): Promise<boolean> {
  const record = await results().get(p.document.uuid);
  if (!record) return false;
  const [allPlans, allSsps, index] = await Promise.all([plans().getAll(), ssps().getAll(), loadWorkspaceIndex()]);
  const { created } = await createPoamsForResults([record], { plans: allPlans, ssps: allSsps, factsOf: controlFactsOf(index) });
  const poam: StoredArtifact<PlanOfActionAndMilestones> | undefined = created[0];
  if (!poam) return false;
  await poams().put({ ...poam, artifact: { ...poam.artifact, metadata: withRevision(poam.artifact.metadata, `POA&M ${origin(p)}`) } });
  return true;
}

function apply(group: Proposal[]): Promise<boolean> {
  const [first] = group as [Proposal];
  if (first.kind === 'result') return applyResults(group as ResultProposal[]);
  if (first.kind === 'implementation') return applyImplementation(first);
  return first.type === 'assessmentPlan' ? applyPlan(first) : applyPoam(first);
}

/** One after the other: many proposals change the same document. */
let queue: Promise<void> = Promise.resolve();

export function accept(ids: readonly string[]): Promise<void> {
  queue = queue.then(async () => {
    const groups = new Map<string, Proposal[]>();
    for (const p of await claim(ids)) {
      const key = p.kind === 'result' ? p.run : p.id;
      groups.set(key, [...(groups.get(key) ?? []), p]);
    }
    for (const group of groups.values()) {
      const applied = await apply(group).catch((error: unknown) => {
        logger.error('Proposal could not be applied', ['ADR-0092'], { component: 'automation', kind: group[0]!.kind, error: String(error) });
        return null;
      });
      await settle(group.map((p) => p.id), applied === null ? 'failed' : applied ? 'accepted' : 'outdated');
    }
  });
  return queue;
}
