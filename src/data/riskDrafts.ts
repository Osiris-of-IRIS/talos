/**
 * Where BSI asks for a risk analysis, and what TALOS proposes for it (ADR-0114 §4; BSI 300-1, annex 3, 13, 32, 33): the elementary threats
 * against the goals with a high need, first those whose controls are not met on the assets behind it. O(assets + controls of the systems
 * behind it + threats × their controls × systems). Pure. Decision IDs: ADR-0114, ADR-0110, ADR-0035.
 */
import { relatedIds, type Asset, type AssetType } from '@/models/asset';
import { GOALS, hasHighNeed, type BusinessProcess, type Goal } from '@/models/businessProcess';
import type { Catalog } from '@/models/catalog';
import type { SystemSecurityPlan } from '@/models/ssp';
import type { ThreatCatalogEntry } from '@/models/threatCatalog';
import { goalsOfThreat } from '@/models/threatGoals';
import type { FailedControls } from './assessedSsp';
import type { StoredArtifact } from './db';
import type { RiskSubject } from './riskRegister';
import type { SspRequirements } from './sspRequirements';
import { buildThreatToControlsIndex, metControls } from './threatControls';

type Ssp = StoredArtifact<SystemSecurityPlan>;

const countOf = (risks: readonly RiskSubject[], kind: RiskSubject['kind'], id: string) => risks.filter((s) => s.kind === kind && s.id === id).length;

export interface ProcessToAnalyse {
  process: BusinessProcess;
  /** Those with a high need. */
  goals: Goal[];
  /** How many risks it has. */
  risks: number;
}

/** Processes with a high need, those without a risk first, else as given. `risks`: what each risk is about. */
export const processesToAnalyse = (processes: readonly BusinessProcess[], risks: readonly RiskSubject[]): ProcessToAnalyse[] =>
  processes
    .filter(hasHighNeed)
    .map((process) => ({ process, goals: GOALS.filter((g) => process.needs[g]?.need === 'high'), risks: countOf(risks, 'process', process.uuid) }))
    .sort((a, b) => Number(a.risks > 0) - Number(b.risks > 0));

const assetIdsOf = (ssp: Ssp): string[] => (ssp.artifact.systemImplementation?.inventoryItems ?? []).flatMap((item) => item.props?.find((p) => p.name === 'asset-id')?.value ?? []);

export interface UncoveredAsset {
  asset: Asset;
  /** Its type has no category, or its SSPs have no control. One that has no SSP yet is no matter of risks. */
  why: 'category' | 'requirements';
}

/** Assets that BSI's categories and controls may not cover, without those that have a risk. Nothing before the first system. */
export function assetsNotCovered(assets: readonly Asset[], types: readonly AssetType[], ssps: readonly Ssp[], risks: readonly RiskSubject[]): UncoveredAsset[] {
  const covered = new Set(ssps.filter((s) => (s.artifact.controlImplementation?.implementedRequirements ?? []).length > 0).flatMap(assetIdsOf));
  const inSystems = new Set(ssps.flatMap(assetIdsOf));
  if (inSystems.size === 0) return [];
  const withCategory = new Set(types.filter((t) => t.targetObjectCategoryUuid).map((t) => t.uuid));
  const known = new Set(risks.filter((s) => s.kind === 'asset').map((s) => s.id));
  return assets.flatMap((asset): UncoveredAsset[] => {
    if (known.has(asset.assetId)) return [];
    if (withCategory.size > 0 && !withCategory.has(asset.assetType)) return [{ asset, why: 'category' }];
    return inSystems.has(asset.assetId) && !covered.has(asset.assetId) ? [{ asset, why: 'requirements' }] : [];
  });
}

/** The assets with all they run on and stand in. */
function withBelow(assetIds: readonly string[], assets: readonly Asset[]): Set<string> {
  const byId = new Map(assets.map((a) => [a.assetId, a]));
  const found = new Set(assetIds);
  // A set hands out what is added while it is walked through.
  for (const id of found) {
    const asset = byId.get(id);
    if (asset) for (const next of [...relatedIds(asset, 'runsOn'), ...relatedIds(asset, 'locatedIn')]) found.add(next);
  }
  return found;
}

export interface ThreatFacts {
  threats: readonly ThreatCatalogEntry[];
  catalogs: StoredArtifact<Catalog>[];
  ssps: readonly Ssp[];
  assets: readonly Asset[];
  requirementsOf: (ssp: Ssp) => SspRequirements | undefined;
  failed: FailedControls;
}

export interface ProposedThreat {
  id: string;
  title: string;
  /** Those of the subject it concerns. */
  goals: Goal[];
  /** Controls against it that the systems behind the subject have to meet, once for each system; and those of them that are not met. */
  controls: number;
  unmet: number;
}

/** `goals`: those of the subject to protect. */
export function proposedThreats({ goals, assetIds }: { goals: readonly Goal[]; assetIds: readonly string[] }, { threats, catalogs, ssps, assets, requirementsOf, failed }: ThreatFacts): ProposedThreat[] {
  const behind = withBelow(assetIds, assets);
  const systems = ssps.filter((s) => assetIdsOf(s).some((id) => behind.has(id))).map((s) => metControls(s, requirementsOf(s), failed));
  const index = buildThreatToControlsIndex(catalogs);
  return threats
    .flatMap(({ id, title }): ProposedThreat[] => {
      const own = goalsOfThreat(id).filter((g) => goals.includes(g));
      if (own.length === 0) return [];
      const met = (index.controls.get(id) ?? []).flatMap(({ keys }) => systems.flatMap((system) => { const key = keys.find((k) => system.has(k)); return key ? [system.get(key)!] : []; }));
      return [{ id, title, goals: own, controls: met.length, unmet: met.filter((ok) => !ok).length }];
    })
    .sort((a, b) => b.unmet - a.unmet || a.id.localeCompare(b.id, 'de', { numeric: true }));
}
