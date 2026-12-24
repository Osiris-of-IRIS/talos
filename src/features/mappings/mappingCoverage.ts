/**
 * How far SSPs cover the controls of another standard, through a mapping (ADR-0073 §3). Pure.
 *
 * Target: the least complete status over the SSPs that still require it (ADR-0055); `not-applicable` counts only
 * alone. Entry: all its applicable targets together, weighed by the relationship. Source control: its best entry.
 * O(requirements) once per set of SSPs, then O(mapped items).
 * Decision IDs: ADR-0073, ADR-0034, ADR-0035, ADR-0055.
 */
import type { FailedControls } from '@/data/assessedSsp';
import { normalizeControlIdKey, type CatalogIndex } from '@/data/catalogResolution';
import type { StoredArtifact } from '@/data/db';
import {
  controlKeys,
  resolveMappings,
  type MappedItem,
  type MappingRow,
  type MappingSide,
} from '@/data/mappingResolution';
import { isNotRequired, requirementStateResolver } from '@/data/requirementState';
import { controlStatus, isMet, type ControlStatus } from '@/models/implementationStatus';
import { isWithdrawn } from '@/models/controlDiff';
import type { MappingCollection } from '@/models/mappingCollection';
import type { SystemSecurityPlan } from '@/models/ssp';

/** Best first: a source control gets the first level any of its entries reaches. */
export const COVERAGE_LEVELS = [
  'full',
  'broader',
  'partial',
  'open',
  'not-in-ssp',
  'not-applicable',
  'no-counterpart',
] as const;
export type CoverageLevel = (typeof COVERAGE_LEVELS)[number];

export interface SspStatus {
  uuid: string;
  title: string;
  /** `failed`: whatever the SSP says, the latest audit found it not satisfied (ADR-0098 §5). */
  bucket: SspStatusBucket;
}
type SspStatusBucket = ControlStatus | 'failed';
/** `gone`: withdrawn, or no longer in the catalog the mapping names. */
export type TargetStatus = SspStatusBucket | 'not-in-ssp' | 'gone';

export interface CoverageTarget extends MappedItem {
  status: TargetStatus;
  ssps: readonly SspStatus[];
}
export interface CoverageEntry {
  relationship: string;
  level: CoverageLevel;
  targets: CoverageTarget[];
}
export interface CoverageControl {
  key: string;
  source: MappedItem;
  level: CoverageLevel;
  entries: CoverageEntry[];
}
export interface MappingCoverage {
  controls: CoverageControl[];
  counts: Record<CoverageLevel, number>;
  /** Controls with a counterpart: what the percentages are of. */
  mapped: number;
}

/** Status of each required control per SSP, under every key a mapping may name it by. */
export type ControlStatuses = ReadonlyMap<string, readonly SspStatus[]>;

export function controlStatuses(
  ssps: readonly StoredArtifact<SystemSecurityPlan>[],
  index: CatalogIndex,
  failed: FailedControls = () => false,
): ControlStatuses {
  const statuses = new Map<string, SspStatus[]>();
  for (const { uuid, artifact } of ssps) {
    const stateOf = requirementStateResolver(index, artifact.importProfile?.href, artifact.backMatter);
    for (const requirement of artifact.controlImplementation?.implementedRequirements ?? []) {
      const { state, control } = stateOf(requirement.controlId);
      if (isNotRequired(state)) continue;
      const said = controlStatus(requirement, control);
      const bucket: SspStatusBucket = failed(uuid, requirement.controlId) ? 'failed' : said === 'alternative' && !isMet(requirement, control) ? 'partial' : said;
      const status = { uuid, title: artifact.metadata.title, bucket };
      const keys = new Set([
        normalizeControlIdKey(requirement.controlId),
        ...(control ? controlKeys(control) : []),
      ]);
      for (const key of keys) {
        const list = statuses.get(key);
        if (list) list.push(status);
        else statuses.set(key, [status]);
      }
    }
  }
  return statuses;
}

/** Least complete first. */
const COMPLETENESS: readonly SspStatusBucket[] = [
  'unspecified',
  'planned',
  'failed',
  'alternative',
  'partial',
  'implemented',
];

function targetStatus(item: MappedItem, side: MappingSide, ssps: readonly SspStatus[]): TargetStatus {
  if (ssps.length > 0) {
    return COMPLETENESS.find((b) => ssps.some((s) => s.bucket === b)) ?? 'not-applicable';
  }
  if (!item.key) return 'not-in-ssp'; // a statement
  const found = item.foundBy !== 'label' && item.control;
  return (found ? isWithdrawn(found) : side.complete) ? 'gone' : 'not-in-ssp';
}

function entryLevel(relationship: string, targets: readonly CoverageTarget[]): CoverageLevel {
  const statuses = targets.map((t) => t.status).filter((s) => s !== 'not-applicable');
  if (statuses.length === 0) return targets.length > 0 ? 'not-applicable' : 'not-in-ssp';
  const isDone = (s: TargetStatus) => s === 'implemented' || s === 'alternative';
  if (statuses.every(isDone)) {
    if (relationship === 'equal-to' || relationship === 'equivalent-to') return 'full';
    return relationship === 'subset-of' ? 'broader' : 'partial';
  }
  if (statuses.some((s) => isDone(s) || s === 'partial' || s === 'failed')) return 'partial';
  return statuses.every((s) => s === 'not-in-ssp' || s === 'gone') ? 'not-in-ssp' : 'open';
}

export function computeCoverage(
  collection: MappingCollection,
  index: CatalogIndex,
  statuses: ControlStatuses,
): MappingCoverage {
  const controls = new Map<string, CoverageControl>();
  /** One source control over all mappings of the collection that name the same source document. */
  const controlOf = (href: string, source: MappedItem): CoverageControl => {
    const key = `${href} ${source.idRef}`;
    const known = controls.get(key);
    if (known) return known;
    const added: CoverageControl = { key, source, level: 'no-counterpart', entries: [] };
    controls.set(key, added);
    return added;
  };
  const toEntry = (row: MappingRow, side: MappingSide): CoverageEntry => {
    const targets = row.targets.map((item): CoverageTarget => {
      const ssps = (item.key && statuses.get(item.key)) || [];
      return { ...item, status: targetStatus(item, side, ssps), ssps };
    });
    return { relationship: row.relationship, level: entryLevel(row.relationship, targets), targets };
  };

  for (const m of resolveMappings(collection, index)) {
    const href = m.mapping.sourceResource?.href ?? '';
    for (const row of m.rows) {
      const entry = row.relationship === 'no-relationship' ? undefined : toEntry(row, m.target);
      for (const source of row.sources) {
        const control = controlOf(href, source);
        if (entry) control.entries.push(entry);
      }
    }
    for (const source of m.unmappedSources) controlOf(href, source);
  }

  const counts = Object.fromEntries(COVERAGE_LEVELS.map((l) => [l, 0])) as Record<CoverageLevel, number>;
  const all = [...controls.values()];
  for (const control of all) {
    control.level =
      COVERAGE_LEVELS.find((l) => control.entries.some((e) => e.level === l)) ?? 'no-counterpart';
    counts[control.level]++;
  }
  return { controls: all, counts, mapped: all.length - counts['no-counterpart'] };
}
