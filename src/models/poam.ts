/**
 * OSCAL Plan of Action and Milestones model (the subset TALOS authors and edits; everything else
 * round-trips through the generic codec). TALOS writes one POA&M per assessment-results document:
 * one item per not-satisfied finding, each with one risk (status, due date = `deadline`) whose planned
 * remediation names the owner (a task's responsible role). Decision IDs: ADR-0003, ADR-0059.
 */
import type { OscalArtifact, Prop, Link, MarkupLine, MarkupMultiline } from './oscalBase';
import type { Finding, Observation } from './assessmentResults';

export type RiskStatus =
  | 'open'
  | 'investigating'
  | 'remediating'
  | 'deviation-requested'
  | 'deviation-approved'
  | 'closed';

export interface ResponsibleRole {
  roleId: string;
  partyUuids?: string[];
  props?: Prop[];
  remarks?: MarkupMultiline;
}

export interface RemediationTask {
  uuid: string;
  type: 'milestone' | 'action' | string;
  title: MarkupLine;
  description?: MarkupMultiline;
  props?: Prop[];
  timing?: unknown;
  responsibleRoles?: ResponsibleRole[];
  remarks?: MarkupMultiline;
}

export interface RiskResponse {
  uuid: string;
  lifecycle: 'recommendation' | 'planned' | 'completed' | string;
  title: MarkupLine;
  description: MarkupMultiline;
  props?: Prop[];
  tasks?: RemediationTask[];
  remarks?: MarkupMultiline;
}

export interface Risk {
  uuid: string;
  title: MarkupLine;
  description: MarkupMultiline;
  statement: MarkupMultiline;
  props?: Prop[];
  links?: Link[];
  status: RiskStatus | string;
  deadline?: string;
  remediations?: RiskResponse[];
  relatedObservations?: { observationUuid: string }[];
  [key: string]: unknown;
}

export interface PoamItem {
  uuid?: string;
  title: MarkupLine;
  description: MarkupMultiline;
  props?: Prop[];
  links?: Link[];
  relatedFindings?: { findingUuid: string }[];
  relatedObservations?: { observationUuid: string }[];
  relatedRisks?: { riskUuid: string }[];
  remarks?: MarkupMultiline;
}

export interface PlanOfActionAndMilestones extends OscalArtifact {
  importSsp?: { href: string; remarks?: MarkupMultiline };
  systemId?: { identifierType?: string; id: string };
  localDefinitions?: unknown;
  observations?: Observation[];
  risks?: Risk[];
  findings?: Finding[];
  poamItems: PoamItem[];
}
