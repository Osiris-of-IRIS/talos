// What the pages of the risk register show, read from what is stored, and changed in what is stored now (ADR-0114). Decision IDs: ADR-0114, ADR-0101, ADR-0100, ADR-0115.
import { ArtifactRepository } from '@/data/artifactRepository';
import { failedControls, poamsBySsp, sspOfPoam } from '@/data/assessedSsp';
import type { CatalogIndex } from '@/data/catalogResolution';
import { getDb, type StoredArtifact } from '@/data/db';
import { newPoam } from '@/data/poamGeneration';
import { loadProcessData } from '@/data/processStore';
import { assetsNotCovered, processesToAnalyse, type ProcessToAnalyse, type ThreatFacts, type UncoveredAsset } from '@/data/riskDrafts';
import { riskCases } from '@/data/riskApproval';
import { riskHome } from '@/data/riskHome';
import { changedNeed, highestNumber, registerRisks, type RiskSubject } from '@/data/riskRegister';
import { riskRows, type RiskRow } from '@/data/riskRows';
import { sspRequirements } from '@/data/sspRequirements';
import { loadThreatCatalog } from '@/data/threatCatalogLoader';
import { loadUserSettings } from '@/data/userSettingsStore';
import { loadWorkspaceIndex } from '@/data/workspaceIndex';
import type { Asset, AssetType } from '@/models/asset';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { AssessmentResults } from '@/models/assessmentResults';
import { needByGoal, needOf, type BusinessProcess, type NeedByGoal } from '@/models/businessProcess';
import type { Catalog } from '@/models/catalog';
import { utcToday } from '@/models/day';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import { methodOf, type RiskMethod } from '@/models/riskMethod';
import type { SystemSecurityPlan } from '@/models/ssp';
import { logger } from '@/shared/logger';
import { poamTitle } from '@/features/poams/actions';
import { controlFinder } from '@/features/poams/risks';

type Ssp = StoredArtifact<SystemSecurityPlan>;
type Poam = StoredArtifact<PlanOfActionAndMilestones>;
const sspRepo = () => ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');
const poamRepo = () => ArtifactRepository.forType<PlanOfActionAndMilestones>('planOfActionAndMilestones');

export interface RiskWorkspace {
  /** The SSP with the method; undefined until the user has chosen one. */
  home?: Ssp;
  method?: RiskMethod;
  ssps: Ssp[];
  rows: RiskRow[];
  /** What each risk of the register is about, also the closed ones. */
  subjects: (RiskSubject & { threats: readonly string[] })[];
  processes: BusinessProcess[];
  assets: Asset[];
  missing: { processes: ProcessToAnalyse[]; assets: UncoveredAsset[] };
  /** By POA&M: SOLLTE that are not met yet and wait for the management. */
  unmet: { poam: string; count: number }[];
}

export interface RiskSources {
  ssps: Ssp[];
  poams: readonly Poam[];
  /** Null when the catalogs could not be read. */
  index: CatalogIndex | null;
  processes: BusinessProcess[];
  assets: readonly Asset[];
  types: readonly AssetType[];
}

/** The need of a process or asset as it is now; undefined when it is gone. */
export function needFinder(processes: readonly BusinessProcess[], assets: readonly Asset[]): (subject: RiskSubject) => NeedByGoal | undefined {
  const byUuid = new Map(processes.map((p) => [p.uuid, p]));
  const byId = new Map(assets.map((a) => [a.assetId, a]));
  return ({ kind, id }) => {
    if (kind === 'process') return byUuid.has(id) ? needByGoal((g) => byUuid.get(id)!.needs[g]?.need) : undefined;
    return byId.has(id) ? needByGoal((g) => needOf(byId.get(id)![g])) : undefined;
  };
}

/** Worked out once from what was read, for the register and the dashboard. */
export function riskWorkspace({ ssps, poams, index, processes, assets, types }: RiskSources, today = utcToday()): RiskWorkspace {
  const home = riskHome(ssps);
  const method = home && methodOf(home.artifact);
  const systems = poams.map(({ uuid, artifact }) => {
    const ssp = sspOfPoam(artifact, ssps);
    return { uuid, poam: artifact, system: ssp?.artifact.metadata.title ?? artifact.metadata.title, controlOf: index ? controlFinder(index, ssp) : () => undefined };
  });
  const needOfSubject = needFinder(processes, assets);
  const rows = riskRows(systems, today).map((r) => {
    const changed = r.subject ? changedNeed(r, needOfSubject(r.subject)) : [];
    return changed.length > 0 ? { ...r, changed } : r;
  });
  const subjects = rows.flatMap((r) => (r.subject ? [{ ...r.subject, threats: r.facts.threats }] : []));
  return {
    ...(home ? { home } : {}),
    ...(method ? { method } : {}),
    ssps,
    rows,
    subjects,
    processes,
    assets: [...assets].sort((a, b) => a.name.localeCompare(b.name)),
    missing: { processes: processesToAnalyse(processes, subjects), assets: assetsNotCovered(assets, types, ssps, subjects) },
    unmet: systems.flatMap(({ uuid, poam, controlOf }) => {
      const count = riskCases(poam, { controlOf, today }).filter((c) => c.step === 'decide' && c.kind === 'temporary').length;
      return count > 0 ? [{ poam: uuid, count }] : [];
    }),
  };
}

/** What the database has beside the documents. */
export async function loadRiskSubjects(): Promise<Pick<RiskSources, 'processes' | 'assets' | 'types'>> {
  const db = await getDb();
  const [{ processes }, assets, types] = await Promise.all([loadProcessData(), db.getAll('assets'), db.getAll('assetTypes')]);
  return { processes, assets, types };
}

export async function loadRiskWorkspace(): Promise<RiskWorkspace> {
  const [ssps, poams, index, subjects] = await Promise.all([sspRepo().getAll(), poamRepo().getAll(), loadWorkspaceIndex(), loadRiskSubjects()]);
  return riskWorkspace({ ssps, poams, index, ...subjects });
}

/** For the proposals; BSI's threats come from the network or the cache. @throws UpstreamLoadError */
export async function loadThreatFacts(): Promise<ThreatFacts> {
  const [{ rows: threats }, catalogs, ssps, plans, results, index, assets] = await Promise.all([
    loadThreatCatalog(),
    ArtifactRepository.forType<Catalog>('catalog').getAll(),
    sspRepo().getAll(),
    ArtifactRepository.forType<AssessmentPlan>('assessmentPlan').getAll(),
    ArtifactRepository.forType<AssessmentResults>('assessmentResults').getAll(),
    loadWorkspaceIndex(),
    getDb().then((db) => db.getAll('assets')),
  ]);
  return { threats, catalogs, ssps, assets, requirementsOf: (ssp) => sspRequirements(index, ssp.artifact), failed: failedControls(results, plans, ssps) };
}

/** Changes the SSP as it is stored now. `note`: for its history, not translated. */
export async function changeSsp(uuid: string, change: (ssp: SystemSecurityPlan) => SystemSecurityPlan, note: string): Promise<void> {
  const record = await sspRepo().get(uuid);
  if (!record) throw new Error(`SSP ${uuid} not found.`);
  await sspRepo().update(uuid, change(record.artifact), undefined, note);
  logger.info('Method or approval saved', ['ADR-0114'], { component: 'risks', note });
}

/** `highest`: the highest number a risk of the workspace has. */
export type RegisterChange = (poam: PlanOfActionAndMilestones, highest: number) => PlanOfActionAndMilestones;

/** Adds risks to the newest POA&M of this SSP; it gets one if it has none. */
export async function addToRegister(home: Ssp, change: RegisterChange, note: string): Promise<void> {
  const start = performance.now();
  const [ssps, poams] = await Promise.all([sspRepo().getAll(), poamRepo().getAll()]);
  const highest = highestNumber(poams.map((p) => p.artifact));
  const newest: Poam | undefined = poamsBySsp(poams, ssps).get(home.uuid)?.at(-1);
  if (newest) await poamRepo().update(newest.uuid, change(newest.artifact, highest), undefined, note);
  else {
    const { creator, documents } = await loadUserSettings();
    const title = home.artifact.metadata.title;
    const made = newPoam({ title: poamTitle(title), sspUuid: home.uuid, sspTitle: title, creator, versioning: documents.versioning }, (poam) => void Object.assign(poam, change(poam, highest)));
    await poamRepo().create({ uuid: made.uuid, type: 'planOfActionAndMilestones', origin: 'user', artifact: made });
  }
  logger.info('Risks added to the register', ['ADR-0114'], { component: 'risks', note, durationMs: Math.round(performance.now() - start) });
}

/** One risk of the register, with what the page needs around it. */
export async function loadRisk(poamUuid: string, key: string) {
  const [record, ssps, { processes }, assets] = await Promise.all([poamRepo().get(poamUuid), sspRepo().getAll(), loadProcessData(), getDb().then((db) => db.getAll('assets'))]);
  const risk = record && registerRisks(record.artifact, utcToday()).find((r) => r.key === key);
  if (!risk) return null;
  const home = riskHome(ssps);
  const method = home && methodOf(home.artifact);
  const { subject } = risk;
  const need = subject && needFinder(processes, assets)(subject);
  const exists = !subject || need !== undefined;
  return { risk, exists, changed: changedNeed(risk, need), ...(need ? { need } : {}), poam: { uuid: record.uuid, title: record.artifact.metadata.title }, ...(method ? { method } : {}) };
}
export type LoadedRisk = NonNullable<Awaited<ReturnType<typeof loadRisk>>>;
