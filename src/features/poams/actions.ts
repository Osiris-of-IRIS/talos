// The actions of a system, worked out from what is stored and written after the user chose (ADR-0101): one POA&M per SSP, the newest one
// takes what is new. Results are a gated input (G11, ADR-0040 §6). Decision IDs: ADR-0101, ADR-0040, ADR-0059, ADR-0098.
import { ArtifactRepository } from '@/data/artifactRepository';
import { poamsBySsp, resultsBySsp } from '@/data/assessedSsp';
import { gateRecord } from '@/data/complianceCheck';
import type { StoredArtifact } from '@/data/db';
import { newPoam } from '@/data/poamGeneration';
import { actionChanges, knownGaps, withActionChange, withGaps, type ActionChange, type Gap } from '@/data/poamUpkeep';
import { sspRequirements, type SspRequirements } from '@/data/sspRequirements';
import { loadUserSettings } from '@/data/userSettingsStore';
import { loadWorkspaceIndex } from '@/data/workspaceIndex';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { AssessmentResults } from '@/models/assessmentResults';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import type { SystemSecurityPlan } from '@/models/ssp';
import { logger } from '@/shared/logger';

type Ssp = StoredArtifact<SystemSecurityPlan>;
type Poam = StoredArtifact<PlanOfActionAndMilestones>;
type Results = StoredArtifact<AssessmentResults>;
const poamRepo = () => ArtifactRepository.forType<PlanOfActionAndMilestones>('planOfActionAndMilestones');

/** Document content, not translated. */
export const poamTitle = (title: string) => `POA&M — ${title}`;

async function loadDocuments() {
  const [ssps, plans, results, poams] = await Promise.all([
    ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').getAll(),
    ArtifactRepository.forType<AssessmentPlan>('assessmentPlan').getAll(),
    ArtifactRepository.forType<AssessmentResults>('assessmentResults').getAll(),
    poamRepo().getAll(),
  ]);
  return { ssps, poams: poamsBySsp(poams, ssps), results: resultsBySsp(results, plans, ssps) };
}

/** Changes from compliant results; the others are named. */
async function gated(changes: readonly ActionChange[], results: readonly Results[]): Promise<{ changes: ActionChange[]; blocked: Results[] }> {
  const blocked: Results[] = [];
  for (const record of results) {
    if (!changes.some((c) => c.results.uuid === record.uuid)) continue;
    if (!(await gateRecord(record, 'poam-results')).usable) blocked.push(record);
  }
  return { changes: changes.filter((c) => !blocked.some((b) => b.uuid === c.results.uuid)), blocked };
}

export interface SystemActions {
  ssp: Ssp;
  poams: Poam[];
  changes: ActionChange[];
  gaps: Gap[];
  /** Results that cannot be used as they are not OSCAL-compliant. */
  blocked: Results[];
  requirements: SspRequirements;
}

export async function loadActions(sspUuid: string): Promise<SystemActions | null> {
  const [documents, index] = await Promise.all([loadDocuments(), loadWorkspaceIndex()]);
  const ssp = documents.ssps.find((s) => s.uuid === sspUuid);
  if (!ssp) return null;
  const poams = documents.poams.get(sspUuid) ?? [];
  const results = documents.results.get(sspUuid) ?? [];
  const all = actionChanges({ poams, results });
  const requirements = sspRequirements(index, ssp.artifact);
  return { ssp, poams, requirements, gaps: knownGaps(ssp.artifact, requirements, { poams, changes: all }), ...(await gated(all, results)) };
}

/** Systems whose audits ask for a change of their POA&M. One without a POA&M is not among them: the dashboard says so. */
export async function waitingActions(): Promise<{ uuid: string; title: string; count: number }[]> {
  const { ssps, poams, results } = await loadDocuments();
  return ssps.flatMap(({ uuid, artifact }) => {
    const own = poams.get(uuid) ?? [];
    const count = own.length === 0 ? 0 : actionChanges({ poams: own, results: results.get(uuid) ?? [] }).length;
    return count > 0 ? [{ uuid, title: artifact.metadata.title, count }] : [];
  });
}

const VERBS: Record<ActionChange['kind'], string> = { close: 'closed', reopen: 'open again', add: 'added' };
/** For the history of the document, not translated. */
export function describeChanges(changes: readonly ActionChange[], gaps: readonly Gap[]): string {
  const counts = (['close', 'reopen', 'add'] as const).map((kind) => [changes.filter((c) => c.kind === kind).length, VERBS[kind]] as const);
  const all = [...counts, [gaps.length, 'taken over from the system security plan'] as const];
  return `Actions: ${all.filter(([n]) => n > 0).map(([n, verb]) => `${n} ${verb}`).join(', ')}`;
}

/** Writes the chosen changes as they are now: what somebody else changed meanwhile is worked out again. Returns the POA&Ms written. */
export async function applyActions(sspUuid: string, chosen: { changes: ReadonlySet<string>; gaps: ReadonlySet<string> }): Promise<string[]> {
  const now = await loadActions(sspUuid);
  if (!now) return [];
  const changes = now.changes.filter((c) => chosen.changes.has(c.id));
  const gaps = now.gaps.filter((g) => chosen.gaps.has(g.controlId));
  if (changes.length + gaps.length === 0) return [];
  const day = new Date().toISOString().slice(0, 10);
  const written: string[] = [];
  const newest = now.poams.at(-1);
  if (!newest) {
    const { creator, documents } = await loadUserSettings();
    const title = now.ssp.artifact.metadata.title;
    const made = newPoam({ title: poamTitle(title), sspUuid, sspTitle: title, creator, versioning: documents.versioning }, (poam) => {
      Object.assign(poam, withGaps(changes.reduce(withActionChange, poam), gaps, day));
    });
    await poamRepo().create({ uuid: made.uuid, type: 'planOfActionAndMilestones', origin: 'user', artifact: made });
    written.push(made.uuid);
  }
  for (const poam of now.poams) {
    const isHere = ({ item }: { item?: { poam: string } }) => (item?.poam ?? newest!.uuid) === poam.uuid;
    const [own, ownGaps] = [changes.filter(isHere), gaps.filter(isHere)];
    if (own.length + ownGaps.length === 0) continue;
    await poamRepo().update(poam.uuid, withGaps(own.reduce(withActionChange, poam.artifact), ownGaps, day), undefined, describeChanges(own, ownGaps));
    written.push(poam.uuid);
  }
  logger.info('Actions updated', ['ADR-0101'], { component: 'poams', changes: changes.length, gaps: gaps.length, documents: written.length });
  return written;
}
