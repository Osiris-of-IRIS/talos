/**
 * Assessment results: created from a plan, recorded per control (ADR-0058; ticket #11b). Pure.
 *
 * One results document per plan (`import-ap` through a back-matter resource, ADR-0054). It copies the
 * plan's objectives (`local-definitions/objectives-and-methods`), reviewed controls and run keyword
 * (ADR-0057 §1) and holds one `result`. A control is "not assessed" until an outcome is recorded;
 * then the result holds, for that control:
 *  - one observation: the evidence text, an optional evidence link (`relevant-evidence`), the
 *    methods of the plan's row (`UNKNOWN` if none) and the date it was collected;
 *  - one finding: target = the control's objective (`objective-id`), else its statement
 *    (`statement-id`), status `satisfied` | `not-satisfied`, linked to the observation.
 * The TALOS prop `assessed-control` on both ties them to the control. Clearing the outcome removes both.
 * Decision IDs: ADR-0058, ADR-0057, ADR-0040, ADR-0045, ADR-0044.
 */
import type { StoredArtifact } from './db';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type {
  AssessmentResults,
  Finding,
  Observation,
  ObjectiveState,
  Origin,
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
  methods: string[];
  /** The plan's objective and method parts, to show how to check. */
  parts: readonly Part[];
  state: RowState;
  evidence: string;
  evidenceHref: string;
  /** `YYYY-MM-DD` of the observation, '' when not assessed. */
  date: string;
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

const controlOf = (props: Observation['props']) => getTalosProp(props, TALOS_PROP.assessedControl);

export function resultRowsOf(ar: AssessmentResults): ResultRow[] {
  const result = ar.results[0];
  const findings = new Map((result?.findings ?? []).map((f) => [controlOf(f.props), f]));
  const observations = new Map((result?.observations ?? []).map((o) => [o.uuid, o]));
  return planRows(ar).map((row) => {
    const finding = findings.get(row.controlId);
    const observation = finding
      ? observations.get(finding.relatedObservations?.[0]?.observationUuid ?? '')
      : undefined;
    const state = finding?.target.status.state;
    return {
      controlId: row.controlId,
      objective: row.objective,
      methods: row.methods,
      parts: row.parts,
      state: state === 'satisfied' || state === 'not-satisfied' ? state : 'not-assessed',
      evidence: observation?.description ?? '',
      evidenceHref: observation?.relevantEvidence?.[0]?.href ?? '',
      date: observation?.collected?.slice(0, 10) ?? '',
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

/** A copy of `ar` with the control's outcome recorded (or cleared for `not-assessed`). */
export function withResultRow(
  ar: AssessmentResults,
  controlId: string,
  record: RowRecord,
): AssessmentResults {
  const next = structuredClone(ar);
  const result = next.results[0]!;
  const oldFinding = (result.findings ?? []).find((f) => controlOf(f.props) === controlId);
  const oldObservationUuid = oldFinding?.relatedObservations?.[0]?.observationUuid;
  result.findings = (result.findings ?? []).filter((f) => controlOf(f.props) !== controlId);
  result.observations = (result.observations ?? []).filter(
    (o) => o.uuid !== oldObservationUuid && controlOf(o.props) !== controlId,
  );

  if (record.state !== 'not-assessed') {
    const row = planRows(next).find((r) => r.controlId === controlId);
    const date = record.date || new Date().toISOString().slice(0, 10);
    const href = record.evidenceHref.trim();
    const origins = originsOf(next);
    const observation: Observation = {
      uuid: oldObservationUuid ?? globalThis.crypto.randomUUID(),
      description: record.evidence,
      props: withTalosProp(undefined, TALOS_PROP.assessedControl, controlId),
      methods: row?.methods.length ? [...row.methods] : ['UNKNOWN'],
      ...(href ? { relevantEvidence: [{ href, description: href }] } : {}),
      ...(origins ? { origins } : {}),
      collected: `${date}T00:00:00Z`,
    };
    const objectiveId = row?.objectiveIds[0];
    const finding: Finding = {
      uuid: oldFinding?.uuid ?? globalThis.crypto.randomUUID(),
      title: record.title || controlId,
      description: record.evidence,
      props: withTalosProp(undefined, TALOS_PROP.assessedControl, controlId),
      target: objectiveId
        ? { type: 'objective-id', targetId: objectiveId, status: { state: record.state } }
        : {
            type: 'statement-id',
            targetId: record.statementId ?? `${controlId}_stm`,
            status: { state: record.state },
          },
      ...(origins ? { origins } : {}),
      relatedObservations: [{ observationUuid: observation.uuid }],
    };
    result.observations.push(observation);
    result.findings.push(finding);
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
