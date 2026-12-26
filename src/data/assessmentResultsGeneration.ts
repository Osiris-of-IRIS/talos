/**
 * Assessment results: created from a plan, recorded per control (ADR-0058; ticket #11b). Pure.
 *
 * One results document per plan (`import-ap` through a back-matter resource, ADR-0054). It copies the
 * plan's objectives (`local-definitions/objectives-and-methods`), reviewed controls and run keyword
 * (ADR-0057 §1) and holds one `result`. A control is "not assessed" until an outcome is recorded;
 * then the result holds, for that control:
 *  - one observation: the evidence text, an optional evidence link (`relevant-evidence`), the
 *    methods used (the planned ones at first, `UNKNOWN` if none), the tool as origin and the date it was collected;
 *  - one finding: target = the control's objective (`objective-id`), else its statement
 *    (`statement-id`), status `satisfied` | `not-satisfied`, linked to the observation.
 * The TALOS prop `assessed-control` on both ties them to the control. Clearing the outcome removes both.
 * What could not be checked is an observation without a finding; several objectives have an observation each beside the control's.
 * Decision IDs: ADR-0058, ADR-0104, ADR-0057, ADR-0040, ADR-0045, ADR-0044.
 */
import type { StoredArtifact } from './db';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type {
  AssessmentResult,
  AssessmentResults,
  Finding,
  Observation,
  ObjectiveState,
  Origin,
  RelevantEvidence,
} from '@/models/assessmentResults';
import type { Part } from '@/models/control';
import type { CreatorSettings } from '@/models/userSettings';
import { OSCAL_AUTHORING_VERSION } from '@/models/oscalBase';
import { newDocumentId } from '@/models/artifactIdentity';
import { ASSESSOR } from '@/models/roles';
import { CREATOR_ROLE_ID } from '@/models/creator';
import { getDocumentKeywords, withDocumentKeywords } from '@/models/documentProps';
import { ensureArtifactResource } from '@/models/backMatter';
import { TALOS_PROP, getTalosProp, withTalosProp } from '@/models/talosProps';
import { applyDefaultCreator } from './defaultCreator';
import { assessmentRowsOf } from './assessmentPlanGeneration';
import { initialVersion, type VersionStrategy } from '@/models/documentVersion';
import { nowTimestamp } from '@/models/timestamps';
import { findReferencedById } from './referenceResolution';

export type RowState = ObjectiveState | 'not-assessed';

export interface ResultRow {
  controlId: string;
  objective: string;
  /** The planned methods. */
  methods: string[];
  /** Those really used; the planned ones until something is recorded. */
  used: string[];
  /** The program that found it out, '' if none did. */
  tool: string;
  /** The plan's objective and method parts, to show how to check. */
  parts: readonly Part[];
  state: RowState;
  evidence: string;
  evidenceHref: string;
  /** `YYYY-MM-DD` of the observation, '' when not assessed. */
  date: string;
  /** Why it could not be checked: it is not assessed, but somebody tried (ADR-0104 §4). */
  notChecked?: string;
}

export interface ResultSummary {
  total: number;
  satisfied: number;
  notSatisfied: number;
  notAssessed: number;
}

export interface CreateAssessmentResultsParams {
  plan: StoredArtifact<AssessmentPlan>;
  title: string;
  creator?: CreatorSettings;
  /** Version strategy of the new document (ADR-0072; default timestamp). */
  versioning?: VersionStrategy;
  /** ISO instant the assessment starts (default: now). */
  start?: string;
}

export function createAssessmentResults(params: CreateAssessmentResultsParams): AssessmentResults {
  const plan = params.plan.artifact;
  const uuid = globalThis.crypto.randomUUID();
  const now = nowTimestamp();
  const keywords = getDocumentKeywords(plan.metadata.props);
  const objectives = plan.localDefinitions?.objectivesAndMethods;
  let ar: AssessmentResults = {
    uuid,
    metadata: {
      title: params.title,
      version: initialVersion(params.versioning ?? 'timestamp', now),
      oscalVersion: OSCAL_AUTHORING_VERSION,
      lastModified: now,
      documentIds: [newDocumentId()],
      roles: [{ id: CREATOR_ROLE_ID, title: 'Creator' }],
      ...(keywords.length > 0 ? { props: withDocumentKeywords(undefined, keywords) } : {}),
    },
    importAp: { href: '' },
    ...(objectives?.length
      ? { localDefinitions: { objectivesAndMethods: structuredClone(objectives) } }
      : {}),
    results: [
      {
        uuid: globalThis.crypto.randomUUID(),
        title: params.title,
        description: '',
        start: params.start ?? nowTimestamp(),
        reviewedControls: structuredClone(plan.reviewedControls),
      },
    ],
  };
  ar.importAp.href = `#${ensureArtifactResource(ar, params.plan.uuid, plan.metadata.title)}`;
  if (params.creator) ar = applyDefaultCreator(ar, params.creator);
  return ar;
}

/** The plan-shaped rows of the results' own objectives and reviewed controls (reuses ADR-0057's reader). */
function planRows(ar: AssessmentResults) {
  const asPlan = {
    uuid: ar.uuid,
    metadata: ar.metadata,
    importSsp: { href: '' },
    localDefinitions: ar.localDefinitions,
    reviewedControls: ar.results[0]?.reviewedControls ?? { controlSelections: [] },
  } as AssessmentPlan;
  return assessmentRowsOf(asPlan);
}

/** Title of an observation that only says why there is none. Text of the document, not translated. */
const NOT_CHECKED = 'Could not be checked';

const controlOf = (props: Observation['props']) => getTalosProp(props, TALOS_PROP.assessedControl);

export function resultRowsOf(ar: AssessmentResults): ResultRow[] {
  const result = ar.results[0];
  const findings = new Map((result?.findings ?? []).map((f) => [controlOf(f.props), f]));
  const observations = new Map((result?.observations ?? []).map((o) => [o.uuid, o]));
  // An observation without a finding: it could not be checked.
  const attempts = new Map((result?.observations ?? []).filter((o) => o.title === NOT_CHECKED).map((o) => [controlOf(o.props), o]));
  return planRows(ar).map((row) => {
    const finding = findings.get(row.controlId);
    const attempt = finding ? undefined : attempts.get(row.controlId);
    const observation = finding
      ? observations.get(finding.relatedObservations?.[0]?.observationUuid ?? '')
      : undefined;
    const state = finding?.target.status.state;
    return {
      controlId: row.controlId,
      objective: row.objective,
      methods: row.methods,
      used: observation?.methods ?? row.methods,
      tool: toolOf(result, observation ?? attempt) ?? '',
      parts: row.parts,
      state: state === 'satisfied' || state === 'not-satisfied' ? state : 'not-assessed',
      evidence: observation?.description ?? '',
      evidenceHref: observation?.relevantEvidence?.[0]?.href ?? '',
      date: (observation ?? attempt)?.collected?.slice(0, 10) ?? '',
      ...(attempt ? { notChecked: attempt.description } : {}),
    };
  });
}

export function resultSummary(ar: AssessmentResults): ResultSummary {
  const rows = resultRowsOf(ar);
  const count = (s: RowState) => rows.filter((r) => r.state === s).length;
  return {
    total: rows.length,
    satisfied: count('satisfied'),
    notSatisfied: count('not-satisfied'),
    notAssessed: count('not-assessed'),
  };
}

/** What was found out about one of several objectives of a control (ADR-0104 §3). */
export interface ObjectiveRecord {
  id: string;
  state: ObjectiveState | 'not-checked';
  evidence: string;
  methods: string[];
}

export interface RowRecord {
  state: RowState;
  evidence: string;
  evidenceHref: string;
  /** `YYYY-MM-DD`; empty = today. */
  date: string;
  /** Finding title: the control's readable name (label and title), from the caller. */
  title: string;
  /** The control's statement part id, when known (finding target without an objective). */
  statementId?: string;
  /** The methods used; without them those already recorded, else the planned ones. */
  methods?: readonly string[];
  /** The program that found it out. */
  tool?: string;
  /** With `not-assessed`: why it could not be checked. */
  notChecked?: string;
  /** The evidence of each objective, beside that of the control. */
  objectives?: readonly ObjectiveRecord[];
}

/** Programs are components of the result; an origin names them by uuid. */
const componentsOf = (result: AssessmentResult | undefined) => (result?.localDefinitions?.components ?? []) as { uuid: string; title: string }[];

const toolOf = (result: AssessmentResult | undefined, observation: Observation | undefined): string | undefined => {
  const uuids = (observation?.origins ?? []).flatMap((o) => o.actors).filter((a) => a.type === 'tool').map((a) => a.actorUuid);
  return componentsOf(result).find((c) => uuids.includes(c.uuid))?.title;
};

/** The origin of what a program found; the program is added to the result once. Changes `result`. */
function originOfTool(result: AssessmentResult, title: string): Origin[] {
  let known = componentsOf(result).find((c) => c.title === title);
  if (!known) {
    known = { uuid: globalThis.crypto.randomUUID(), title };
    const component = { ...known, type: 'software', description: title, status: { state: 'operational' } };
    result.localDefinitions = { ...result.localDefinitions, components: [...(result.localDefinitions?.components ?? []), component] };
  }
  return [{ actors: [{ type: 'tool', actorUuid: known.uuid }] }];
}

/** Who assessed, as OSCAL's `origins` of an observation or finding (ADR-0099 §1); none if nobody was named. */
function originsOf({ metadata }: AssessmentResults): Origin[] | undefined {
  const uuids = (metadata.responsibleParties ?? []).filter((r) => r.roleId === ASSESSOR).flatMap((r) => r.partyUuids);
  return uuids.length > 0 ? [{ actors: uuids.map((actorUuid) => ({ type: 'party', actorUuid, roleId: ASSESSOR })) }] : undefined;
}

/** `next`, where the assessors changed since `before`: what they recorded names them; an origin of somebody else, such as a tool, stays. */
export function withAssessors(before: AssessmentResults, next: AssessmentResults): AssessmentResults {
  const former = JSON.stringify(originsOf(before));
  const origins = originsOf(next);
  for (const entry of next.results.flatMap((r) => [...(r.observations ?? []), ...(r.findings ?? [])])) {
    if (entry.origins && JSON.stringify(entry.origins) !== former) continue;
    if (origins) entry.origins = structuredClone(origins);
    else delete entry.origins;
  }
  return next;
}

/** The evidence with its first link changed; further ones, from elsewhere, stay. */
function evidenceWith(evidence: RelevantEvidence[] | undefined, href: string): RelevantEvidence[] {
  const [first, ...others] = evidence ?? [];
  if (first && (first.href ?? '') === href) return evidence!;
  return href ? [{ href, description: href }, ...others] : others;
}

/**
 * A copy of `ar` with the control's outcome recorded (or cleared for `not-assessed`). What a document from elsewhere says beyond the
 * fields of the row stays: further observations and evidence, remarks, and an origin that is no assessor (ADR-0058 §2a).
 */
export function withResultRow(ar: AssessmentResults, controlId: string, record: RowRecord): AssessmentResults {
  const next = structuredClone(ar);
  const result = next.results[0]!;
  const findings = result.findings ?? [];
  const observations = result.observations ?? [];
  const oldFinding = findings.find((f) => controlOf(f.props) === controlId);
  const oldUuid = oldFinding?.relatedObservations?.[0]?.observationUuid;
  const old = observations.find((o) => o.uuid === oldUuid);
  const collected = `${record.date || new Date().toISOString().slice(0, 10)}T00:00:00Z`;

  if (record.state === 'not-assessed') {
    result.findings = findings.filter((f) => controlOf(f.props) !== controlId);
    result.observations = observations.filter((o) => o.uuid !== oldUuid && controlOf(o.props) !== controlId);
    if (record.notChecked?.trim()) {
      const origins = record.tool ? originOfTool(result, record.tool) : originsOf(next);
      result.observations.push({
        uuid: globalThis.crypto.randomUUID(),
        title: NOT_CHECKED,
        description: record.notChecked.trim(),
        props: withTalosProp(undefined, TALOS_PROP.assessedControl, controlId),
        methods: record.methods?.length ? [...record.methods] : ['UNKNOWN'],
        ...(origins ? { origins } : {}),
        collected,
      });
    }
  } else {
    const row = planRows(next).find((r) => r.controlId === controlId);
    const methods = record.methods ?? old?.methods ?? row?.methods ?? [];
    const evidence = evidenceWith(old?.relevantEvidence, record.evidenceHref.trim());
    const origins = record.tool ? originOfTool(result, record.tool) : (old?.origins ?? originsOf(next));
    const props = withTalosProp(old?.props, TALOS_PROP.assessedControl, controlId);
    const observation: Observation = {
      ...old,
      uuid: oldUuid ?? globalThis.crypto.randomUUID(),
      description: record.evidence,
      props,
      methods: methods.length > 0 ? [...methods] : ['UNKNOWN'],
      collected,
    };
    delete observation.relevantEvidence;
    delete observation.origins;
    if (evidence.length > 0) observation.relevantEvidence = evidence;
    if (origins) observation.origins = origins;
    const perObjective = (record.objectives ?? []).map(
      (o): Observation => ({
        uuid: globalThis.crypto.randomUUID(),
        title: o.id,
        description: `${o.state}: ${o.evidence}`,
        props: withTalosProp(undefined, TALOS_PROP.assessedControl, controlId),
        methods: o.methods.length > 0 ? [...o.methods] : ['UNKNOWN'],
        ...(origins ? { origins: structuredClone(origins) } : {}),
        collected,
      }),
    );
    // What the last recording said about the same objectives, and that it could not be checked. With another outcome it says nothing true
    // about any of them any more; TALOS wrote those: its prop, the id of an objective as title, and its state (ADR-0058 §2a).
    const changed = oldFinding !== undefined && oldFinding.target.status.state !== record.state;
    const ofObjective = (o: Observation) => /^\S+$/.test(o.title ?? '') && /^(not-)?satisfied: /.test(o.description);
    const outdated = new Set([NOT_CHECKED, ...perObjective.map((o) => o.title)]);
    const replaced = new Set(observations.filter((o) => o.uuid !== oldUuid && o.title && (outdated.has(o.title) || (changed && ofObjective(o))) && controlOf(o.props) === controlId).map((o) => o.uuid));
    const objectiveId = row?.objectiveIds[0];
    const finding: Finding = {
      ...oldFinding,
      uuid: oldFinding?.uuid ?? globalThis.crypto.randomUUID(),
      title: record.title || controlId,
      description: record.evidence,
      props: withTalosProp(oldFinding?.props, TALOS_PROP.assessedControl, controlId),
      target: {
        ...oldFinding?.target,
        ...(objectiveId ? { type: 'objective-id' as const, targetId: objectiveId } : { type: 'statement-id' as const, targetId: record.statementId ?? `${controlId}_stm` }),
        status: { state: record.state },
      },
      relatedObservations: [
        { observationUuid: observation.uuid },
        ...(oldFinding?.relatedObservations ?? []).slice(1).filter((r) => !replaced.has(r.observationUuid)),
        ...perObjective.map((o) => ({ observationUuid: o.uuid })),
      ],
    };
    delete finding.origins;
    if (origins) finding.origins = structuredClone(origins);
    const kept = observations.filter((o) => !replaced.has(o.uuid));
    result.observations = [...(old ? kept.map((o) => (o === old ? observation : o)) : [...kept, observation]), ...perObjective];
    result.findings = oldFinding ? findings.map((f) => (f === oldFinding ? finding : f)) : [...findings, finding];
  }
  if (result.observations.length === 0) delete result.observations;
  if (result.findings.length === 0) delete result.findings;
  return next;
}

/** The plan a results document imports (`import-ap`), if it is among `plans`. */
export function resultsPlan(
  ar: AssessmentResults,
  plans: readonly StoredArtifact<AssessmentPlan>[],
): StoredArtifact<AssessmentPlan> | undefined {
  return findReferencedById({ href: ar.importAp?.href, backMatter: ar.backMatter }, plans);
}
