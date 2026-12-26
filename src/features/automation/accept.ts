// Writes what the user accepted (ADR-0092), and into the document's history where it came from. Refuses when the document is no longer
// as it was when the change was proposed. Texts in documents are not translated. Decision IDs: ADR-0092, ADR-0040, ADR-0072.
import { ArtifactRepository } from '@/data/artifactRepository';
import { createAssessmentResults, withResultRow } from '@/data/assessmentResultsGeneration';
import { gateRecord } from '@/data/complianceCheck';
import { loadUserSettings } from '@/data/userSettingsStore';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { AssessmentResults } from '@/models/assessmentResults';
import { setImplementationStatus, type ImplementationStatus } from '@/models/implementationStatus';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import { withRevision } from '@/models/revision';
import type { SystemSecurityPlan } from '@/models/ssp';
import { addPeople, loadPeople } from '@/data/peopleStore';
import { changePlace, findPlace, listOf } from '@/data/responsiblePlaces';
import type { OscalArtifact } from '@/models/oscalBase';
import { findPerson, personToParty } from '@/models/people';
import { changeResponsible, peopleOf, removeResponsible } from '@/models/responsible';
import { logger } from '@/shared/logger';
import { planOf, poamOf } from './drafts';
import { claim, settle, type DocumentProposal, type ImplementationProposal, type Proposal, type ResponsibilityProposal, type ResultProposal } from './store';

const ssps = () => ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');
const plans = () => ArtifactRepository.forType<AssessmentPlan>('assessmentPlan');
const results = () => ArtifactRepository.forType<AssessmentResults>('assessmentResults');
const poams = () => ArtifactRepository.forType<PlanOfActionAndMilestones>('planOfActionAndMilestones');

const origin = ({ source, reason }: Proposal) => `proposed by ${source}${reason ? `: ${reason}` : ''}`;

/** false: the document is no longer as it was. */
async function applyImplementation(p: ImplementationProposal): Promise<boolean> {
  const next = structuredClone((await ssps().get(p.document.uuid))?.artifact);
  const requirement = next?.controlImplementation.implementedRequirements.find((r) => r.controlId === p.control.id);
  // A person may describe what has no description yet (ADR-0100 §3); a program only changes one.
  if (requirement && !requirement.byComponents?.length && !p.before.status && !p.before.description && next!.systemImplementation.components.some((c) => c.uuid === p.component.uuid)) {
    requirement.byComponents = [{ uuid: globalThis.crypto.randomUUID(), componentUuid: p.component.uuid, description: '' }];
  }
  const by = requirement?.byComponents?.find((b) => b.componentUuid === p.component.uuid);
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

/** Who is responsible, as the person answered (ADR-0100 §3). */
async function applyResponsibility(p: ResponsibilityProposal): Promise<boolean> {
  const repository = ArtifactRepository.forType<OscalArtifact>(p.type);
  const document = (await repository.get(p.document.uuid))?.artifact;
  const place = document && findPlace(p.type, document, p.subject);
  const entry = place && listOf(place).find((r) => r.roleId === p.role.id);
  if (!document || !place || !entry) return false;
  const directory = await loadPeople();
  const person = directory.people.find((x) => x.uuid === p.person.uuid);
  const others = peopleOf({ metadata: document.metadata, list: listOf(place) }, entry).filter((x) => x.uuid !== p.person.uuid);
  // Nobody was named, so everybody with the role was meant: the others still are.
  const holders = others.length === 0 && !peopleOf({ metadata: document.metadata, list: listOf(place) }, entry).length ? directory.people.filter((x) => x.uuid !== p.person.uuid && x.roleIds.includes(p.role.id)).map(personToParty) : [];
  let people = [...others, ...holders];
  let what = `${p.person.name} declined`;
  if (p.decision === 'confirm') {
    people = [...others, person ? personToParty(person) : { uuid: p.person.uuid, type: 'person', name: p.person.name }];
    what = `${p.person.name} confirmed`;
  } else if (p.decision === 'other') {
    const { email } = p.other!;
    const name = p.other!.name.trim();
    const successor = findPerson(directory, email || name) ?? { uuid: globalThis.crypto.randomUUID(), name, ...(email ? { email } : {}), roleIds: [] };
    await addPeople({ roles: [], people: [successor] });
    people = [...others, personToParty(successor)];
    what = `${successor.name} instead of ${p.person.name}`;
  }
  const next = changePlace(p.type, document, p.subject, (state) => (people.length > 0 ? changeResponsible(state, p.role, people, place.form) : removeResponsible(state, p.role.id)));
  await repository.update(p.document.uuid, next, undefined, `Responsibility ${origin(p)}\n\n${p.title} (${p.role.title}): ${what}`);
  return true;
}

/** Those of one call: one assessment, written at once. */
async function applyResults(all: ResultProposal[]): Promise<boolean> {
  const [first] = all as [ResultProposal];
  const plan = await plans().get(first.document.uuid);
  if (!plan || !(await gateRecord(plan, 'assessment-results-plan')).usable) return false;
  const existing = await results().get(first.run);
  const { creator, documents } = await loadUserSettings();
  // A program can use several tools for one assessment.
  const tools = [...new Set(all.map((p) => p.reason))].join(', ');
  const start = all.map((p) => p.after.date).sort()[0];
  let next =
    existing?.artifact ??
    createAssessmentResults({ plan, title: `${first.document.title} – ${tools}`, creator, versioning: documents.versioning, start: `${start}T00:00:00Z` });
  for (const { control, after, reason } of all) {
    const { state, ...found } = after;
    const outcome = state === 'not-checked' ? { state: 'not-assessed' as const, notChecked: after.evidence } : { state };
    next = withResultRow(next, control.id, { ...found, ...outcome, methods: after.methods ?? [], tool: reason, evidenceHref: '', title: control.label });
  }
  const note = `${all.length} results accepted, ${origin({ ...first, reason: tools })}`;
  if (existing) await results().update(first.run, next, undefined, note);
  else await results().create({ uuid: first.run, type: 'assessmentResults', origin: 'user', artifact: { ...next, metadata: withRevision(next.metadata, note) } });
  return true;
}

async function applyPlan(p: DocumentProposal): Promise<boolean> {
  const plan = await planOf(p);
  if (!plan) return false;
  await plans().create({ uuid: plan.uuid, type: 'assessmentPlan', origin: 'user', artifact: { ...plan, metadata: withRevision(plan.metadata, `Plan ${origin(p)}`) } });
  return true;
}

async function applyPoam(p: DocumentProposal): Promise<boolean> {
  const draft = await poamOf(p);
  if (!draft) return false;
  const { poam, changes } = draft;
  if (changes) await poams().update(poam.uuid, poam, undefined, `Change ${origin(p)}\n\n${changes}`);
  else await poams().create({ uuid: poam.uuid, type: 'planOfActionAndMilestones', origin: 'user', artifact: { ...poam, metadata: withRevision(poam.metadata, `POA&M ${origin(p)}`) } });
  return true;
}

function apply(group: Proposal[]): Promise<boolean> {
  const [first] = group as [Proposal];
  if (first.kind === 'result') return applyResults(group as ResultProposal[]);
  if (first.kind === 'implementation') return applyImplementation(first);
  if (first.kind === 'responsibility') return applyResponsibility(first);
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
