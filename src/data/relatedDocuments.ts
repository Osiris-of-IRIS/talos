/**
 * What belongs to a document (ADR-0113 §2): what it builds on, through all levels; what builds on it directly; and below an SSP its whole
 * assessment. References are found as everywhere (ADR-0067). And what its actions ask for next. Pure; the links of all documents are worked out
 * once per list of documents: O(references × documents of the types they may name). Decision IDs: ADR-0113, ADR-0067, ADR-0103, ADR-0114.
 */
import type { Catalog } from '@/models/catalog';
import type { Control } from '@/models/control';
import type { OscalArtifact, OscalArtifactType } from '@/models/oscalBase';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import { referencesOf } from './artifactReferences';
import { indexCatalogControls, normalizeControlIdKey } from './catalogResolution';
import type { StoredArtifact } from './db';
import { itemState, overdueSince, riskOf } from './poamState';
import { candidateFromRecord, isCertainTier, resolveReference, type ReferenceCandidate } from './referenceResolution';
import { riskCases } from './riskApproval';
import { registerRisks, type RegisterStep } from './riskRegister';

const ORDER: readonly OscalArtifactType[] = ['systemSecurityPlan', 'componentDefinition', 'profile', 'catalog', 'mappingCollection', 'assessmentPlan', 'assessmentResults', 'planOfActionAndMilestones'];
const ASSESSMENT: ReadonlySet<OscalArtifactType> = new Set(['assessmentPlan', 'assessmentResults', 'planOfActionAndMilestones']);

interface Links {
  /** What a document builds on. */
  up: Map<string, StoredArtifact[]>;
  down: Map<string, StoredArtifact[]>;
}
const known = new WeakMap<readonly StoredArtifact[], Links>();

function linksOf(pool: readonly StoredArtifact[]): Links {
  const cached = known.get(pool);
  if (cached) return cached;
  const links: Links = { up: new Map(), down: new Map() };
  const byType = new Map<OscalArtifactType, ReferenceCandidate<StoredArtifact>[]>();
  for (const r of pool) byType.set(r.type, [...(byType.get(r.type) ?? []), candidateFromRecord(r)]);
  const add = (map: Links['up'], from: string, to: StoredArtifact) => {
    const list = map.get(from) ?? [];
    if (!list.includes(to)) map.set(from, [...list, to]);
  };
  for (const record of pool) {
    const artifact = record.artifact as OscalArtifact;
    for (const { href, targetTypes, needsId } of referencesOf(record.type, artifact)) {
      const candidates = targetTypes.flatMap((type) => byType.get(type) ?? []);
      const found = resolveReference({ href, backMatter: artifact.backMatter, baseLibraryPath: record.identity?.libraryPath }, { targetTypes, candidates });
      if (found.status !== 'resolved' || found.match.kind !== 'workspace' || (needsId && !isCertainTier(found.match.tier))) continue;
      add(links.up, record.uuid, found.match.value);
      add(links.down, found.match.value.uuid, record);
    }
  }
  known.set(pool, links);
  return links;
}

/** In the order of the workflow, without `record` itself. */
export function relatedDocuments(record: StoredArtifact, pool: readonly StoredArtifact[]): StoredArtifact[] {
  const { up, down } = linksOf(pool);
  const found = new Map<string, StoredArtifact>();
  const climb = (uuid: string) => {
    for (const source of up.get(uuid) ?? []) {
      if (found.has(source.uuid)) continue;
      found.set(source.uuid, source);
      climb(source.uuid);
    }
  };
  /** From an SSP or within an assessment, everything below belongs to it; from others only what builds on them directly. */
  const descend = (uuid: string, whole: boolean) => {
    for (const user of down.get(uuid) ?? []) {
      if (found.has(user.uuid)) continue;
      found.set(user.uuid, user);
      if (whole) descend(user.uuid, true);
    }
  };
  climb(record.uuid);
  const ssp = ASSESSMENT.has(record.type) ? [...found.values()].find((r) => r.type === 'systemSecurityPlan') : undefined;
  if (ssp) descend(ssp.uuid, true);
  descend(record.uuid, record.type === 'systemSecurityPlan' || ASSESSMENT.has(record.type));
  found.delete(record.uuid);
  return [...found.values()].sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type));
}

/** A risk of the register somebody has to do something about, beside its measures. */
const WAITING: ReadonlySet<RegisterStep> = new Set(['rate', 'submit', 'decide', 'review']);

export type DocumentStepId = 'overdue' | 'classify' | 'decide' | 'register' | 'open' | 'results' | 'plan';
export interface DocumentStep {
  id: DocumentStepId;
  to: string;
  count?: number;
}

/** `today`: `YYYY-MM-DD`. Steps of one kind stand once per plan of action, as each is a page of its own. */
export function nextSteps(record: StoredArtifact, pool: readonly StoredArtifact[], today: string): DocumentStep[] {
  if (record.type !== 'systemSecurityPlan' && !ASSESSMENT.has(record.type)) return [];
  const related = [record, ...relatedDocuments(record, pool)];
  const of = (type: OscalArtifactType) => related.filter((r) => r.type === type);
  const controls = of('catalog').map((c) => indexCatalogControls(c.artifact as Catalog));
  const controlOf = (id: string): Control | undefined => controls.map((c) => c.get(normalizeControlIdKey(id))).find(Boolean);
  const steps = of('planOfActionAndMilestones').flatMap((r): DocumentStep[] => {
    const poam = r.artifact as PlanOfActionAndMilestones;
    const risks = poam.poamItems.map((item) => riskOf(poam, item));
    const cases = riskCases(poam, { controlOf, today });
    const count = (id: DocumentStepId, n: number, to: string): DocumentStep[] => (n > 0 ? [{ id, count: n, to }] : []);
    const page = `/poams/${r.uuid}`;
    return [
      ...count('overdue', risks.filter((risk) => overdueSince(risk, today)).length, page),
      ...count('classify', cases.filter((c) => c.step === 'classify' || c.step === 'analyse').length, `${page}/risks`),
      ...count('decide', cases.filter((c) => c.step === 'decide').length, `${page}/risks`),
      ...count('register', registerRisks(poam, today).filter((risk) => WAITING.has(risk.step)).length, '/risks'),
      ...count('open', risks.filter((risk) => itemState(risk, today) === 'open').length, page),
    ];
  });
  const plans = of('assessmentPlan');
  if (plans.length === 0 && record.type === 'systemSecurityPlan') return [...steps, { id: 'plan', to: '/assessment-plans/assistant' }];
  if (plans.length > 0 && of('assessmentResults').length === 0) return [...steps, { id: 'results', to: `/assessment-plans/${plans[0]!.uuid}` }];
  return steps;
}
