/**
 * BSI's version strategies (ADR-0072): how `metadata.version` is spelled shows how it is managed — a
 * timestamp (equal to `last-modified`), `autosemver-MAJOR.MINOR.PATCH`, or free text. Pure rules; saving
 * applies them in `ArtifactRepository.update`. Linear in the number of entries of the document.
 * Decision IDs: ADR-0072, ADR-0062.
 */
import type { AssessmentPlan } from './assessmentPlan';
import type { AssessmentResults } from './assessmentResults';
import type { ComponentDefinition } from './componentDefinition';
import type { OscalArtifact, OscalArtifactType } from './oscalBase';
import type { PlanOfActionAndMilestones } from './poam';
import type { Profile, ProfileGroup, SelectControlById } from './profile';
import type { SystemSecurityPlan } from './ssp';
import { nowTimestamp } from './timestamps';

export const VERSION_STRATEGIES = ['timestamp', 'autosemver', 'manual'] as const;
export type VersionStrategy = (typeof VERSION_STRATEGIES)[number];

/** What a document starts with when its version is written by hand. */
export const FIRST_VERSION = '1.0.0';

const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
const AUTOSEMVER = /^autosemver-(\d+)\.(\d+)\.(\d+)(?:-draft)?$/;
const PLAIN_NUMBER = /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?$/;

const autosemver = (major: number, minor: number, patch: number) => `autosemver-${major}.${minor}.${patch}`;

export function strategyOf(version: string | undefined): VersionStrategy {
  const v = (version ?? '').trim();
  if (TIMESTAMP.test(v)) return 'timestamp';
  return AUTOSEMVER.test(v) ? 'autosemver' : 'manual';
}

/** The version a new document starts with. */
export function initialVersion(strategy: VersionStrategy, lastModified: string): string {
  return switchStrategy(FIRST_VERSION, strategy, lastModified);
}

/** The version after the user picked another strategy; unchanged when it already follows it. */
export function switchStrategy(version: string, to: VersionStrategy, now: string = nowTimestamp()): string {
  const from = strategyOf(version);
  if (from === to) return version;
  if (to === 'timestamp') return now;
  if (to === 'manual') return from === 'autosemver' ? version.trim().replace('autosemver-', '') : FIRST_VERSION;
  const [, major, minor, patch] = PLAIN_NUMBER.exec(version.trim()) ?? [];
  return major === undefined ? autosemver(1, 0, 0) : autosemver(Number(major), Number(minor ?? 0), Number(patch ?? 0));
}

/** The entries whose addition or removal is a MAJOR or a MINOR change. */
interface Entries {
  major: string[];
  minor: string[];
}

function selected(kind: string, selections: SelectControlById[] | undefined): string[] {
  return (selections ?? []).flatMap((s) => [
    ...(s.withIds ?? []).map((id) => `${kind}:${s.withChildControls ?? ''}:${id}`),
    ...(s.matching ?? []).map((m) => `${kind}:${s.withChildControls ?? ''}:${JSON.stringify(m)}`),
  ]);
}

const groupNames = (groups: ProfileGroup[] | undefined): string[] =>
  (groups ?? []).flatMap((g) => [g.id ?? g.title, ...groupNames(g.groups)]);

function entriesOf(type: OscalArtifactType, artifact: OscalArtifact): Entries {
  switch (type) {
    case 'profile': {
      const p = artifact as Profile;
      return {
        major: groupNames(p.merge?.custom?.groups),
        // By position, not by href: resolving a reference writes another href for the same source.
        minor: (p.imports ?? []).flatMap((imp, i) =>
          [
            'import',
            ...(imp.includeAll ? ['all'] : []),
            ...selected('include', imp.includeControls),
            ...selected('exclude', imp.excludeControls),
          ].map((entry) => `${i}:${entry}`),
        ),
      };
    }
    case 'componentDefinition': {
      const components = (artifact as ComponentDefinition).components ?? [];
      return {
        major: components.map((c) => c.uuid),
        minor: components.flatMap((c) =>
          (c.controlImplementations ?? []).flatMap((ci) =>
            (ci.implementedRequirements ?? []).map((r) => `${c.uuid}:${ci.uuid}:${r.controlId}`),
          ),
        ),
      };
    }
    case 'systemSecurityPlan': {
      const ssp = artifact as SystemSecurityPlan;
      return {
        major: (ssp.systemImplementation?.components ?? []).map((c) => c.uuid),
        minor: (ssp.controlImplementation?.implementedRequirements ?? []).map((r) => r.controlId),
      };
    }
    case 'assessmentPlan': {
      const selections = (artifact as AssessmentPlan).reviewedControls?.controlSelections ?? [];
      return {
        major: [],
        minor: selections.flatMap((s) => [
          ...(s.includeAll ? ['all'] : []),
          ...(s.includeControls ?? []).map((c) => `include:${c.controlId}`),
          ...(s.excludeControls ?? []).map((c) => `exclude:${c.controlId}`),
        ]),
      };
    }
    case 'assessmentResults': {
      const results = (artifact as AssessmentResults).results ?? [];
      return { major: results.map((r) => r.uuid), minor: results.flatMap((r) => (r.findings ?? []).map((f) => f.uuid)) };
    }
    case 'planOfActionAndMilestones':
      return { major: [], minor: ((artifact as PlanOfActionAndMilestones).poamItems ?? []).map((i) => i.uuid ?? i.title) };
    default:
      return { major: [], minor: [] }; // no editor
  }
}

function sameEntries(a: string[], b: string[]): boolean {
  const before = new Set(a);
  const after = new Set(b);
  return before.size === after.size && [...before].every((x) => after.has(x));
}

/** The version `next` is saved with, given the stored `previous` one. */
export function nextVersion(type: OscalArtifactType, next: OscalArtifact, previous: OscalArtifact, now: string): string {
  const version = next.metadata.version;
  const strategy = strategyOf(version);
  if (strategy === 'timestamp') return now;
  // Just switched to autosemver: the number the user saw is the first one.
  if (strategy === 'manual' || strategyOf(previous.metadata?.version) !== 'autosemver') return version;
  const [major, minor, patch] = AUTOSEMVER.exec(version.trim())!.slice(1).map(Number) as [number, number, number];
  const before = entriesOf(type, previous);
  const after = entriesOf(type, next);
  if (!sameEntries(before.major, after.major)) return autosemver(major + 1, 0, 0);
  if (!sameEntries(before.minor, after.minor)) return autosemver(major, minor + 1, 0);
  return autosemver(major, minor, patch + 1);
}

/** Stamp a document that is about to be stored for the first time: one instant for date and version. */
export function stampNew(artifact: OscalArtifact, now: string = nowTimestamp()): void {
  artifact.metadata.lastModified = now;
  if (strategyOf(artifact.metadata.version) === 'timestamp') artifact.metadata.version = now;
}
