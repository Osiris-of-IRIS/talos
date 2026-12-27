/**
 * OSCAL Plan of Action and Milestones model (the subset TALOS authors and edits; everything else
 * round-trips through the generic codec). TALOS keeps one POA&M per SSP (ADR-0101):
 * one item per action, each with one risk (status, due date = `deadline`) whose planned
 * remediation names the owner (a task's responsible role). Decision IDs: ADR-0003, ADR-0059, ADR-0101.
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

/** An entry in the history of a risk. TALOS writes one per decision: closed, accepted, open again (ADR-0101). */
export interface RiskLogEntry {
  uuid: string;
  title?: MarkupLine;
  description?: MarkupMultiline;
  props?: Prop[];
  start: string;
  /** Of an acceptance: the last day it holds. */
  end?: string;
  links?: Link[];
  loggedBy?: { partyUuid: string; roleId?: string }[];
  statusChange?: RiskStatus | string;
  remarks?: MarkupMultiline;
  [key: string]: unknown;
}

/** A rating of a risk by somebody: named values in a system of names. */
export interface RiskCharacterization {
  origin: { actors: { type: 'tool' | 'assessment-platform' | 'party' | string; actorUuid: string }[] };
  facets: { name: string; system: string; value: string; props?: Prop[]; remarks?: MarkupMultiline }[];
  props?: Prop[];
}

export interface Risk {
  uuid: string;
  title: MarkupLine;
  description: MarkupMultiline;
  statement: MarkupMultiline;
  props?: Prop[];
  links?: Link[];
  status: RiskStatus | string;
  /** `id` and `system` are URIs. */
  threatIds?: { system: string; id: string; href?: string }[];
  characterizations?: RiskCharacterization[];
  /** Measures that already make it smaller. */
  mitigatingFactors?: { uuid: string; implementationUuid?: string; description: MarkupMultiline; props?: Prop[]; links?: Link[] }[];
  deadline?: string;
  remediations?: RiskResponse[];
  riskLog?: { entries: RiskLogEntry[] };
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
