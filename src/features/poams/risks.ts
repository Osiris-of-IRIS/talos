// The risks of a POA&M as the management sees them, loaded with the control of the system's own profile, and changed in what is stored now
// (ADR-0103). Decision IDs: ADR-0103, ADR-0101, ADR-0098.
import { ArtifactRepository } from '@/data/artifactRepository';
import { sspOfPoam } from '@/data/assessedSsp';
import { resolveControl, type CatalogIndex } from '@/data/catalogResolution';
import type { StoredArtifact } from '@/data/db';
import { controlOfItem } from '@/data/poamState';
import { riskCases, type RiskCase } from '@/data/riskApproval';
import { riskHome } from '@/data/riskHome';
import { sspRequirements } from '@/data/sspRequirements';
import { loadWorkspaceIndex } from '@/data/workspaceIndex';
import type { Control } from '@/models/control';
import { utcToday } from '@/models/day';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import { methodOf, type RiskMethod } from '@/models/riskMethod';
import type { SystemSecurityPlan } from '@/models/ssp';
import { logger } from '@/shared/logger';
import { loadActions } from './actions';

type Ssp = StoredArtifact<SystemSecurityPlan>;
type Poam = StoredArtifact<PlanOfActionAndMilestones>;
const poamRepo = () => ArtifactRepository.forType<PlanOfActionAndMilestones>('planOfActionAndMilestones');

/** As the profile of the system tailors it; without a system, as the catalog has it. */
export function controlFinder(index: CatalogIndex, ssp: Ssp | undefined): (id: string) => Control | undefined {
  if (!ssp) return (id) => resolveControl(index, id)?.control;
  const { resolve } = sspRequirements(index, ssp.artifact);
  return (id) => resolve(id).control;
}

export interface PoamRisks {
  poam: Poam;
  ssp?: Ssp;
  cases: RiskCase[];
  controlOf: (id: string) => Control | undefined;
  /** Actions whose control cannot be looked up. */
  unknown: number;
  /** The institution's own scales and limit (ADR-0114). */
  method?: RiskMethod;
  /** Controls that are not met and have no action. */
  withoutAction: number;
}

export async function loadRisks(uuid: string): Promise<PoamRisks | null> {
  const [poam, ssps, index] = await Promise.all([poamRepo().get(uuid), ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').getAll(), loadWorkspaceIndex()]);
  if (!poam) return null;
  const ssp = sspOfPoam(poam.artifact, ssps);
  const controlOf = controlFinder(index, ssp);
  const actions = ssp && (await loadActions(ssp.uuid));
  const home = riskHome(ssps);
  const method = home && methodOf(home.artifact);
  return {
    poam,
    ...(method ? { method } : {}),
    ...(ssp ? { ssp } : {}),
    controlOf,
    cases: riskCases(poam.artifact, { controlOf, today: utcToday() }),
    unknown: poam.artifact.poamItems.filter((item) => controlOfItem(item) !== undefined && !controlOf(controlOfItem(item)!)).length,
    withoutAction: actions?.gaps.filter((g) => g.suggested).length ?? 0,
  };
}

/** Changes the POA&M as it is stored now. `note`: for its history, not translated. */
export async function changePoam(uuid: string, change: (poam: PlanOfActionAndMilestones) => PlanOfActionAndMilestones, note: string): Promise<void> {
  const record = await poamRepo().get(uuid);
  if (!record) throw new Error(`POA&M ${uuid} not found.`);
  await poamRepo().update(uuid, change(record.artifact), undefined, note);
  logger.info('Risks of a POA&M decided', ['ADR-0103'], { component: 'poams', note });
}
