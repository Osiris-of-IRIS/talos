// What the pages of the risk register show, read from what is stored, and changed in what is stored now (ADR-0114). Decision IDs: ADR-0114, ADR-0101, ADR-0100.
import { ArtifactRepository } from '@/data/artifactRepository';
import { failedControls, poamsBySsp, sspOfPoam } from '@/data/assessedSsp';
import { getDb, type StoredArtifact } from '@/data/db';
import { newPoam } from '@/data/poamGeneration';
import { loadProcessData } from '@/data/processStore';
import { assetsNotCovered, processesToAnalyse, type ProcessToAnalyse, type ThreatFacts, type UncoveredAsset } from '@/data/riskDrafts';
import { riskHome } from '@/data/riskHome';
import { highestNumber, registerRisks, type RiskSubject } from '@/data/riskRegister';
import { riskRows, type RiskRow } from '@/data/riskRows';
import { sspRequirements } from '@/data/sspRequirements';
import { loadThreatCatalog } from '@/data/threatCatalogLoader';
import { loadUserSettings } from '@/data/userSettingsStore';
import { loadWorkspaceIndex } from '@/data/workspaceIndex';
import type { Asset } from '@/models/asset';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { AssessmentResults } from '@/models/assessmentResults';
import type { BusinessProcess } from '@/models/businessProcess';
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
}

export async function loadRiskWorkspace(): Promise<RiskWorkspace> {
  const db = await getDb();
  const [ssps, poams, index, { processes }, assets, types] = await Promise.all([sspRepo().getAll(), poamRepo().getAll(), loadWorkspaceIndex(), loadProcessData(), db.getAll('assets'), db.getAll('assetTypes')]);
  const home = riskHome(ssps);
  const method = home && methodOf(home.artifact);
  const today = utcToday();
  const rows = riskRows(
    poams.map(({ uuid, artifact }) => {
      const ssp = sspOfPoam(artifact, ssps);
      return { uuid, poam: artifact, system: ssp?.artifact.metadata.title ?? artifact.metadata.title, controlOf: controlFinder(index, ssp) };
    }),
    today,
  );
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
  };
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
  const exists = !subject || (subject.kind === 'process' ? processes.some((p) => p.uuid === subject.id) : assets.some((a) => a.assetId === subject.id));
  return { risk, exists, poam: { uuid: record.uuid, title: record.artifact.metadata.title }, ...(method ? { method } : {}) };
}
export type LoadedRisk = NonNullable<Awaited<ReturnType<typeof loadRisk>>>;
