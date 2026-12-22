/**
 * What the ring on the dashboard shows (ADR-0076): the state of every SSP and, for more than 24 of them, of SSP groups.
 * Pure. The numbers come from Control Coverage and Assessment State, so ring and tables cannot disagree.
 * O(SSPs × groups) for the few top-level groups. Decision IDs: ADR-0076, ADR-0034, ADR-0037, ADR-0060.
 */
import type { StoredArtifact } from '@/data/db';
import { descendantChain } from '@/data/sspGroupHierarchy';
import { getSspGroupIds } from '@/data/sspGroupMembership';
import type { SspGroup } from '@/models/sspGroup';
import type { SystemSecurityPlan } from '@/models/ssp';
import type { AssessmentState } from './assessmentState';
import type { ControlCoverageSummary } from './controlCoverage';

export const MAX_SEGMENTS = 24;
/** Id of the segment, and of the address, for SSPs without a group. */
export const UNGROUPED = 'none';

interface Numbers {
  implemented: number;
  /** "Partial" or "alternative". */
  partly: number;
  /** Required and applicable controls. */
  total: number;
  /** Controls with a current finding, satisfied or not … */
  assessed: number;
  /** … of these: like the Assessment State table, with the ones that are not applicable. */
  required: number;
  open: number;
  /** Among the open ones. */
  overdue: number;
  /** SSPs with failed controls but no POA&M. */
  unplanned: number;
}
export interface SspPosture extends Numbers {
  uuid: string;
  title: string;
  groups: string[];
}
export interface PostureFigures extends Numbers {
  ssps: number;
}
export interface PostureSegment extends PostureFigures {
  kind: 'ssp' | 'group' | 'others';
  id: string;
  /** Empty for `UNGROUPED` and `others`: the page names them. */
  title: string;
  /** A click leads to the SSP or shows the group. */
  opens: boolean;
}
export interface RingView {
  /** The opened group; null: all SSPs. */
  scope: { id: string; title: string } | null;
  segments: PostureSegment[];
  /** Every SSP once, however many segments it is in. */
  figures: PostureFigures;
}

export function sspPostures(
  ssps: readonly StoredArtifact<SystemSecurityPlan>[],
  coverage: ControlCoverageSummary,
  assessment: AssessmentState,
): SspPosture[] {
  const coverageOf = new Map(coverage.bySsp.map((r) => [r.uuid, r]));
  const assessmentOf = new Map(assessment.bySsp.map((r) => [r.uuid, r]));
  return ssps.map(({ uuid, artifact }) => {
    const c = coverageOf.get(uuid);
    const a = assessmentOf.get(uuid);
    const failed = a?.counts['not-satisfied'] ?? 0;
    return {
      uuid,
      title: artifact.metadata.title,
      groups: getSspGroupIds(artifact),
      implemented: c?.counts.implemented ?? 0,
      partly: (c?.counts.partial ?? 0) + (c?.counts.alternative ?? 0),
      total: c ? c.total - c.counts['not-applicable'] : 0,
      assessed: (a?.counts.satisfied ?? 0) + failed,
      required: a?.total ?? 0,
      open: a?.poam.open ?? 0,
      overdue: a?.poam.overdue ?? 0,
      unplanned: failed > 0 && !a?.hasPoam ? 1 : 0,
    };
  });
}

function sum(ssps: Iterable<SspPosture>): PostureFigures {
  const all: PostureFigures = { ssps: 0, implemented: 0, partly: 0, total: 0, assessed: 0, required: 0, open: 0, overdue: 0, unplanned: 0 };
  for (const s of ssps) {
    all.ssps++;
    all.implemented += s.implemented;
    all.partly += s.partly;
    all.total += s.total;
    all.assessed += s.assessed;
    all.required += s.required;
    all.open += s.open;
    all.overdue += s.overdue;
    all.unplanned += s.unplanned;
  }
  return all;
}

type Draft = Pick<PostureSegment, 'kind' | 'id' | 'title' | 'opens'> & { members: readonly SspPosture[] };
const draftOf = (s: SspPosture): Draft => ({ kind: 'ssp', id: s.uuid, title: s.title, opens: true, members: [s] });
const finished = ({ members, ...draft }: Draft): PostureSegment => ({ ...draft, ...sum(members) });
const byTitle = (a: { title: string; id: string }, b: { title: string; id: string }) =>
  a.title.localeCompare(b.title) || a.id.localeCompare(b.id);

/** At most 24: the ones that need attention keep their segment, the rest shares the last one. */
function limited(drafts: Draft[]): PostureSegment[] {
  const pairs = drafts.map((draft) => ({ draft, segment: finished(draft) }));
  if (pairs.length <= MAX_SEGMENTS) return pairs.map((p) => p.segment);
  const ranked = [...pairs].sort((a, b) => b.segment.overdue - a.segment.overdue || b.segment.open - a.segment.open);
  const kept = new Set(ranked.slice(0, MAX_SEGMENTS - 1));
  const rest = new Set(pairs.filter((p) => !kept.has(p)).flatMap((p) => p.draft.members));
  const others = finished({ kind: 'others', id: 'others', title: '', opens: false, members: [...rest] });
  return [...pairs.filter((p) => kept.has(p)).map((p) => p.segment), others];
}

const inGroup = (group: string, ssps: readonly SspPosture[], groups: SspGroup[]) => {
  const chain = new Set(descendantChain(group, groups));
  return ssps.filter((s) => s.groups.some((g) => chain.has(g)));
};

/** `parent`: the group these SSPs are shown for, null for all. */
function segmentsOf(ssps: readonly SspPosture[], groups: SspGroup[], parent: string | null, seen = new Set<string>()): PostureSegment[] {
  const single = () => limited(ssps.map(draftOf).sort(byTitle));
  if (ssps.length <= MAX_SEGMENTS || parent === UNGROUPED) return single();
  const known = new Set(groups.map((g) => g.uuid));
  const level = groups.filter((g) =>
    parent === null ? !g.parentGroupUuid || !known.has(g.parentGroupUuid) : g.parentGroupUuid === parent && !seen.has(g.uuid),
  );
  const drafts: Draft[] = level
    .map((g): Draft => ({ kind: 'group', id: g.uuid, title: g.title, opens: true, members: inGroup(g.uuid, ssps, groups) }))
    .filter((d) => d.members.length > 0)
    .sort(byTitle);
  if (drafts.length === 0) return single();
  const grouped = new Set(drafts.flatMap((d) => d.members));
  const rest = ssps.filter((s) => !grouped.has(s));
  if (rest.length > 0) drafts.push({ kind: 'group', id: UNGROUPED, title: '', opens: parent === null, members: rest });
  // A ring with one segment says nothing: show what is in it.
  if (drafts.length === 1) return segmentsOf(ssps, groups, drafts[0]!.id, new Set([...seen, drafts[0]!.id]));
  return limited(drafts);
}

/** `scope`: the uuid of a group, `UNGROUPED`, or nothing (also a group that does not exist) for all SSPs. */
export function ringView(ssps: readonly SspPosture[], groups: SspGroup[], scope: string | null = null): RingView {
  if (scope === UNGROUPED) {
    const known = new Set(groups.map((g) => g.uuid));
    const roots = groups.filter((g) => !g.parentGroupUuid || !known.has(g.parentGroupUuid));
    const grouped = new Set(roots.flatMap((g) => inGroup(g.uuid, ssps, groups)));
    const members = ssps.filter((s) => !grouped.has(s));
    return { scope: { id: UNGROUPED, title: '' }, segments: segmentsOf(members, groups, UNGROUPED), figures: sum(members) };
  }
  const group = groups.find((g) => g.uuid === scope);
  const members = group ? inGroup(group.uuid, ssps, groups) : ssps;
  return {
    scope: group ? { id: group.uuid, title: group.title } : null,
    segments: segmentsOf(members, groups, group?.uuid ?? null, new Set(group ? [group.uuid] : [])),
    figures: sum(members),
  };
}
