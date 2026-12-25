/**
 * OSCAL Assessment Results model (the subset TALOS authors and edits; everything else round-trips
 * through the generic codec). One results document per assessment plan (`import-ap`); it copies the
 * plan's objectives into its own `local-definitions` so findings can target them by id. Per assessed
 * control: one observation (evidence, methods, date) and one finding (satisfied / not-satisfied).
 * Decision IDs: ADR-0003, ADR-0058.
 */
import type { OscalArtifact, Prop, Link, MarkupLine, MarkupMultiline } from './oscalBase';
import type { LocalObjective, ReviewedControls } from './assessmentPlan';

export interface RelevantEvidence {
  href?: string;
  description: MarkupMultiline;
  props?: Prop[];
  links?: Link[];
  remarks?: MarkupMultiline;
}

/** Who found it out: a party, a tool or a platform. */
export interface Origin {
  actors: { type: string; actorUuid: string; roleId?: string }[];
  relatedTasks?: unknown[];
}

export interface Observation {
  uuid: string;
  title?: MarkupLine;
  description: MarkupMultiline;
  props?: Prop[];
  links?: Link[];
  /** EXAMINE | INTERVIEW | TEST | UNKNOWN (others allowed). */
  methods: string[];
  types?: string[];
  origins?: Origin[];
  subjects?: unknown[];
  relevantEvidence?: RelevantEvidence[];
  collected: string;
  expires?: string;
  remarks?: MarkupMultiline;
}

export type ObjectiveState = 'satisfied' | 'not-satisfied';

export interface FindingTarget {
  type: 'statement-id' | 'objective-id';
  targetId: string;
  title?: MarkupLine;
  description?: MarkupMultiline;
  props?: Prop[];
  links?: Link[];
  status: { state: ObjectiveState | string; reason?: string; remarks?: MarkupMultiline };
  implementationStatus?: unknown;
  remarks?: MarkupMultiline;
}

export interface Finding {
  uuid: string;
  title: MarkupLine;
  description: MarkupMultiline;
  props?: Prop[];
  links?: Link[];
  origins?: Origin[];
  target: FindingTarget;
  implementationStatementUuid?: string;
  relatedObservations?: { observationUuid: string; remarks?: MarkupMultiline }[];
  relatedRisks?: { riskUuid: string; remarks?: MarkupMultiline }[];
  remarks?: MarkupMultiline;
}

export interface AssessmentResult {
  uuid: string;
  title: MarkupLine;
  description: MarkupMultiline;
  start: string;
  end?: string;
  props?: Prop[];
  links?: Link[];
  localDefinitions?: { components?: unknown[]; [key: string]: unknown };
  reviewedControls: ReviewedControls;
  attestations?: unknown[];
  assessmentLog?: unknown;
  observations?: Observation[];
  risks?: unknown[];
  findings?: Finding[];
  remarks?: MarkupMultiline;
}

export interface AssessmentResults extends OscalArtifact {
  importAp: { href: string; remarks?: MarkupMultiline };
  localDefinitions?: {
    objectivesAndMethods?: LocalObjective[];
    activities?: unknown[];
    remarks?: MarkupMultiline;
  };
  results: AssessmentResult[];
}
