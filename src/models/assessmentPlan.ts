/**
 * OSCAL Assessment Plan model (the subset TALOS authors and edits; everything else round-trips
 * through the generic codec). One plan assesses one SSP (`import-ssp`, PO Q1 2026-12-20); plans of
 * one assessment run share a keyword (ADR-0045 `keywords`). Decision IDs: ADR-0003, ADR-0057.
 */
import type { OscalArtifact, Prop, Link, MarkupMultiline } from './oscalBase';
import type { AssessmentTask, TermPart } from './assessmentTasks';
import type { Part } from './control';

export interface ImportSsp {
  href: string;
  remarks?: MarkupMultiline;
}

export interface SelectControlById {
  controlId: string;
  statementIds?: string[];
}

export interface ControlSelection {
  description?: MarkupMultiline;
  props?: Prop[];
  links?: Link[];
  includeAll?: Record<string, never>;
  includeControls?: SelectControlById[];
  excludeControls?: SelectControlById[];
  remarks?: MarkupMultiline;
}

export interface ReviewedControls {
  description?: MarkupMultiline;
  props?: Prop[];
  links?: Link[];
  controlSelections: ControlSelection[];
  controlObjectiveSelections?: unknown[];
  remarks?: MarkupMultiline;
}

/** OSCAL `local-objective`: "a local definition of a control objective for this assessment". TALOS
 * keeps one per assessed control, the TALOS prop `objective-source` says where it came from. */
export interface LocalObjective {
  controlId: string;
  description?: MarkupMultiline;
  props?: Prop[];
  links?: Link[];
  parts: Part[];
  remarks?: MarkupMultiline;
}

/** OSCAL `select-subject-by-id`. */
export interface SelectSubjectById {
  subjectUuid: string;
  type: string;
  remarks?: MarkupMultiline;
}

export interface AssessmentSubject {
  type: string;
  description?: MarkupMultiline;
  props?: Prop[];
  links?: Link[];
  includeAll?: Record<string, never>;
  includeSubjects?: SelectSubjectById[];
  excludeSubjects?: SelectSubjectById[];
  remarks?: MarkupMultiline;
}

export interface AssessmentPlanLocalDefinitions {
  objectivesAndMethods?: LocalObjective[];
  activities?: unknown[];
  components?: unknown[];
  inventoryItems?: unknown[];
  users?: unknown[];
  remarks?: MarkupMultiline;
}

export interface AssessmentPlan extends OscalArtifact {
  importSsp: ImportSsp;
  localDefinitions?: AssessmentPlanLocalDefinitions;
  termsAndConditions?: { parts?: TermPart[] };
  reviewedControls: ReviewedControls;
  assessmentSubjects?: AssessmentSubject[];
  assessmentAssets?: unknown;
  tasks?: AssessmentTask[];
}
