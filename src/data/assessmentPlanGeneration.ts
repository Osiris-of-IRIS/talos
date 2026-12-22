/**
 * Assessment-plan generation and row editing (ADR-0057; PO 2026-12-20, ticket #11a). Pure.
 *
 * One plan per SSP (OSCAL `import-ssp` names exactly one). The assessed controls are the SSP's
 * implemented requirements that are still a requirement (removed and withdrawn are left out,
 * ADR-0055) and pass the scope filters — AND across filters, OR within one. For every control the
 * plan keeps a `local-objective` (objective + method parts) copied from the first source that has
 * one, by precedence:
 *   manual (edited in the plan) → profile (authored, added by the SSP's baseline) → catalog
 *   (authored) → generated (marked parts of a bootstrap profile, else generated now).
 * Its TALOS prop `objective-source` records which. A source objective without a method gets the
 * method of the control's BSI action word. Decision IDs: ADR-0057, ADR-0040, ADR-0055, ADR-0045.
 */
import type { StoredArtifact } from './db';
import type { Catalog } from '@/models/catalog';
import type { Control, Part } from '@/models/control';
import type { Profile } from '@/models/profile';
import type { ComponentDefinition } from '@/models/componentDefinition';
import { componentSourceKey } from './componentSource';
import type { SystemSecurityPlan, SspImplementedRequirement } from '@/models/ssp';
import type { AssessmentPlan, AssessmentSubject, LocalObjective } from '@/models/assessmentPlan';
import type { CreatorSettings } from '@/models/userSettings';
import {
  authoredAssessmentParts,
  controlActionWord,
  isMethod,
  isObjective,
  generatedAssessmentParts,
  methodsForActionWord,
  methodsOf,
  objectiveProse,
  storedGeneratedAssessmentParts,
} from '@/models/assessmentObjectives';
import { withMethod, withObjectiveText } from '@/models/assessmentParts';
import { OSCAL_AUTHORING_VERSION } from '@/models/oscalBase';
import { newDocumentId } from '@/models/artifactIdentity';
import { CREATOR_ROLE_ID } from '@/models/creator';
import { withDocumentKeywords } from '@/models/documentProps';
import { ensureArtifactResource } from '@/models/backMatter';
import { TALOS_PROP, getTalosProp, withTalosProp, withoutTalosProp } from '@/models/talosProps';
import {
  indexCatalogControls,
  normalizeControlIdKey,
  resolveControl,
  type CatalogIndex,
} from './catalogResolution';
import { requirementStateResolver } from './requirementState';
import { resolveProfileControlOrigins } from './profileImportResolution';
import { applyDefaultCreator } from './defaultCreator';
import { initialVersion, type VersionStrategy } from '@/models/documentVersion';
import { nowTimestamp } from '@/models/timestamps';

export type ObjectiveSource = 'manual' | 'profile' | 'catalog' | 'generated';
const SOURCES: readonly ObjectiveSource[] = ['manual', 'profile', 'catalog', 'generated'];

export interface AssessmentScopeFilters {
  /** Only controls of this catalog or profile; for a profile, `includeNested: false` keeps only the
   * controls it selects from catalogs itself (not those inherited through imported profiles). */
  controlSource?: { uuid: string; includeNested: boolean };
  methods?: string[];
  objectiveIds?: string[];
  roleIds?: string[];
  actionWords?: string[];
  componentDefinitionUuids?: string[];
}

export interface AssessmentRow {
  controlId: string;
  objective: string;
  methods: string[];
  source: ObjectiveSource;
  objectiveIds: string[];
  /** The objective and method parts themselves. */
  parts: readonly Part[];
}

export type SkipReason = 'removed' | 'withdrawn' | 'unknown';

export interface GenerateAssessmentPlanParams {
  ssp: StoredArtifact<SystemSecurityPlan>;
  /** Workspace index (`buildWorkspaceIndex`): the SSP's baseline, tailored. */
  index: CatalogIndex;
  catalogs: StoredArtifact<Catalog>[];
  profiles: StoredArtifact<Profile>[];
  filters: AssessmentScopeFilters;
  /** Workspace component-definitions, for that filter (ADR-0063: resolved, not compared by uuid). */
  componentDefinitions?: readonly StoredArtifact<ComponentDefinition>[];
  /** The run's keyword, shared by every plan of the run (PO Q1). */
  keyword: string;
  /** The run's title; the plan is titled "<title> — <SSP title>". */
  title: string;
  creator?: CreatorSettings;
  /** Version strategy of the new document (ADR-0072; default timestamp). */
  versioning?: VersionStrategy;
  /** `controlSourceKeys(filters.controlSource, …)`, precomputed for a run over many SSPs. */
  controlSourceKeys?: Set<string>;
}

export interface GenerateAssessmentPlanResult {
  plan: AssessmentPlan;
  rows: AssessmentRow[];
  skipped: { controlId: string; reason: SkipReason }[];
  /** No control in scope: OSCAL requires at least one reviewed control, so the plan must not be stored. */
  empty: boolean;
}

/** The objective and method parts for `control`, each from the first source that has one, and the
 * strongest source involved (precedence above, minus manual; ADR-0068 §1). */
export function effectiveAssessmentParts(
  control: Control,
  catalogControl: Control | undefined,
): { parts: Part[]; source: ObjectiveSource } {
  const catalogPartIds = new Set((catalogControl?.parts ?? []).map((p) => p.id).filter(Boolean));
  const authored = authoredAssessmentParts(control);
  const fromProfile = authored.filter((p) => !p.id || !catalogPartIds.has(p.id));
  const fromCatalog = authored.filter((p) => p.id && catalogPartIds.has(p.id));
  const generated = generatedAssessmentParts(control);
  const stored = storedGeneratedAssessmentParts(control);
  const layers: { source: ObjectiveSource; parts: Part[] }[] = [
    { source: 'profile', parts: fromProfile },
    { source: 'catalog', parts: fromCatalog },
    { source: 'generated', parts: stored },
    { source: 'generated', parts: generated },
  ];
  const objective = layers.findIndex((l) => l.parts.some(isObjective));
  const method = layers.findIndex((l) => methodsOf(l.parts).length > 0);
  return {
    parts: [...layers[objective]!.parts.filter((p) => !isMethod(p)), ...layers[method]!.parts.filter(isMethod)],
    source: layers[Math.min(objective, method)]!.source,
  };
}

function rowFromParts(
  controlId: string,
  parts: readonly Part[],
  source: ObjectiveSource,
): AssessmentRow {
  return {
    controlId,
    objective: objectiveProse(parts),
    methods: methodsOf(parts),
    source,
    objectiveIds: parts.filter((p) => p.name !== 'assessment-method' && p.id).map((p) => p.id!),
    parts,
  };
}

const anyOf = (wanted: string[] | undefined, have: readonly string[]) =>
  !wanted || wanted.length === 0 || wanted.some((w) => have.includes(w));

function requirementRoleIds(r: SspImplementedRequirement): string[] {
  return [
    ...(r.responsibleRoles ?? []),
    ...(r.byComponents ?? []).flatMap((bc) => bc.responsibleRoles ?? []),
  ].map((x) => x.roleId);
}

/** Control ids (normalized) of the filter's catalog or profile; undefined when it names nothing known.
 * Compute it once per run and pass it as `controlSourceKeys` when planning many SSPs. */
export function controlSourceKeys(
  filter: NonNullable<AssessmentScopeFilters['controlSource']>,
  catalogs: StoredArtifact<Catalog>[],
  profiles: StoredArtifact<Profile>[],
): Set<string> | undefined {
  const catalog = catalogs.find((c) => c.uuid === filter.uuid);
  if (catalog)
    return new Set([...indexCatalogControls(catalog.artifact).keys()].map(normalizeControlIdKey));
  const profile = profiles.find((p) => p.uuid === filter.uuid);
  if (!profile) return undefined;
  const origins = resolveProfileControlOrigins(profile.artifact, catalogs, profiles);
  return new Set(
    [...origins].filter(([, o]) => filter.includeNested || o === 'direct').map(([k]) => k),
  );
}

function subjectsOf(ssp: SystemSecurityPlan): AssessmentSubject[] {
  const subjects: AssessmentSubject[] = [{ type: 'component', includeAll: {} }];
  const items = ssp.systemImplementation?.inventoryItems ?? [];
  if (items.length > 0) {
    subjects.push({
      type: 'inventory-item',
      includeSubjects: items.map((i) => ({ subjectUuid: i.uuid, type: 'inventory-item' })),
    });
  }
  return subjects;
}

function localObjective(controlId: string, parts: Part[], source: ObjectiveSource): LocalObjective {
  return {
    controlId,
    props: withTalosProp(undefined, TALOS_PROP.objectiveSource, source),
    parts: structuredClone(parts),
  };
}

/** What the control's sources say, by precedence (tailored control against its catalog's own). */
const partsFromSources = (index: CatalogIndex, control: Control) =>
  effectiveAssessmentParts(control, resolveControl(index, control.id)?.control);

/** Generate the plan for one SSP. O(requirements) after the baseline is resolved once. */
export function generateAssessmentPlan(
  params: GenerateAssessmentPlanParams,
): GenerateAssessmentPlanResult {
  const { ssp, index, filters, catalogs, profiles } = params;
  const doc = ssp.artifact;
  const stateOf = requirementStateResolver(index, doc.importProfile?.href, doc.backMatter);
  const sourceKeys = filters.controlSource
    ? (params.controlSourceKeys ?? controlSourceKeys(filters.controlSource, catalogs, profiles))
    : undefined;
  const componentSource = new Map(
    (doc.systemImplementation?.components ?? []).map((c) => [
      c.uuid,
      filters.componentDefinitionUuids?.length
        ? componentSourceKey(c, doc.backMatter, params.componentDefinitions ?? [])
        : undefined,
    ]),
  );

  const rows: AssessmentRow[] = [];
  const objectives: LocalObjective[] = [];
  const skipped: GenerateAssessmentPlanResult['skipped'] = [];
  for (const requirement of doc.controlImplementation?.implementedRequirements ?? []) {
    const state = stateOf(requirement.controlId);
    if (state.state !== 'required' || !state.control) {
      skipped.push({
        controlId: requirement.controlId,
        reason: state.state === 'required' ? 'unknown' : state.state,
      });
      continue;
    }
    const control = state.control;
    if (
      sourceKeys &&
      !sourceKeys.has(normalizeControlIdKey(requirement.controlId)) &&
      !sourceKeys.has(normalizeControlIdKey(control.id))
    )
      continue;
    if (!anyOf(filters.actionWords, [controlActionWord(control) ?? ''])) continue;
    if (!anyOf(filters.roleIds, requirementRoleIds(requirement))) continue;
    const cdefs = (requirement.byComponents ?? []).map(
      (bc) => componentSource.get(bc.componentUuid) ?? '',
    );
    if (!anyOf(filters.componentDefinitionUuids, cdefs)) continue;
    const { parts, source } = partsFromSources(index, control);
    const row = rowFromParts(requirement.controlId, parts, source);
    if (!anyOf(filters.methods, row.methods) || !anyOf(filters.objectiveIds, row.objectiveIds))
      continue;
    rows.push(row);
    objectives.push(localObjective(requirement.controlId, parts, source));
  }

  const uuid = globalThis.crypto.randomUUID();
  const now = nowTimestamp();
  let plan: AssessmentPlan = {
    uuid,
    metadata: {
      title: `${params.title} — ${doc.metadata.title}`,
      version: initialVersion(params.versioning ?? 'timestamp', now),
      oscalVersion: OSCAL_AUTHORING_VERSION,
      lastModified: now,
      documentIds: [newDocumentId()],
      roles: [{ id: CREATOR_ROLE_ID, title: 'Creator' }],
      props: withDocumentKeywords(undefined, params.keyword.trim() ? [params.keyword.trim()] : []),
    },
    importSsp: { href: '' },
    localDefinitions: objectives.length > 0 ? { objectivesAndMethods: objectives } : undefined,
    reviewedControls: {
      controlSelections: [{ includeControls: rows.map((r) => ({ controlId: r.controlId })) }],
    },
    assessmentSubjects: subjectsOf(doc),
  };
  if (!plan.localDefinitions) delete plan.localDefinitions;
  if (!plan.metadata.props?.length) delete plan.metadata.props;
  plan.importSsp.href = `#${ensureArtifactResource(plan, ssp.uuid, doc.metadata.title)}`;
  if (params.creator) plan = applyDefaultCreator(plan, params.creator);
  return { plan, rows, skipped, empty: rows.length === 0 };
}

// ---- Reading and editing a stored plan's rows (the table editor) --------------------------------

function sourceOf(objective: LocalObjective): ObjectiveSource {
  const value = getTalosProp(objective.props, TALOS_PROP.objectiveSource);
  return SOURCES.includes(value as ObjectiveSource) ? (value as ObjectiveSource) : 'manual';
}

const NO_PARTS: readonly Part[] = [];

/** One row per reviewed control (`include-controls` order); a control without a local objective
 * (e.g. a plan made elsewhere) shows empty and as `manual`. */
export function assessmentRowsOf(plan: AssessmentPlan): AssessmentRow[] {
  const byControl = new Map(
    (plan.localDefinitions?.objectivesAndMethods ?? []).map((o) => [o.controlId, o]),
  );
  return includedIds(plan).map((controlId) => {
    const o = byControl.get(controlId);
    return o
      ? rowFromParts(controlId, o.parts, sourceOf(o))
      : { controlId, objective: '', methods: [], source: 'manual', objectiveIds: [], parts: NO_PARTS };
  });
}

/** A copy of `plan` with the row's objective and methods replaced by a manual edit (ADR-0057 §2). */
export function withEditedRow(
  plan: AssessmentPlan,
  controlId: string,
  edit: { objective: string; methods: string[] },
): AssessmentPlan {
  const current = objectiveOf(plan, controlId)?.parts ?? [];
  let parts = withObjectiveText(current, edit.objective, controlId);
  for (const method of new Set([...methodsOf(current), ...edit.methods]))
    parts = withMethod(parts, method, edit.methods.includes(method), controlId);
  return withRowParts(plan, controlId, parts);
}

const objectiveOf = (plan: AssessmentPlan, controlId: string) =>
  plan.localDefinitions?.objectivesAndMethods?.find((o) => o.controlId === controlId);

/** `plan` with the row's assessment parts replaced by a manual edit (ADR-0068 §1). Everything else is
 * shared with `plan`, so a table of a thousand rows draws only the edited one again. */
export function withRowParts(plan: AssessmentPlan, controlId: string, parts: Part[]): AssessmentPlan {
  const list = plan.localDefinitions?.objectivesAndMethods ?? [];
  const current = objectiveOf(plan, controlId);
  const edited: LocalObjective = {
    ...current,
    controlId,
    parts,
    props: withTalosProp(withoutTalosProp(current?.props, TALOS_PROP.objectiveSource), TALOS_PROP.objectiveSource, 'manual'),
  };
  const objectivesAndMethods = current ? list.map((o) => (o === current ? edited : o)) : [...list, edited];
  return { ...plan, localDefinitions: { ...plan.localDefinitions, objectivesAndMethods } };
}

const includedIds = (plan: AssessmentPlan) =>
  plan.reviewedControls.controlSelections.flatMap((s) => s.includeControls ?? []).map((c) => c.controlId);

/** Controls of the SSP that are still required and not in the plan, by id. None when the plan reviews all. */
export function addableControls(
  plan: AssessmentPlan,
  ssp: SystemSecurityPlan,
  index: CatalogIndex,
): Map<string, Control> {
  const out = new Map<string, Control>();
  if (plan.reviewedControls.controlSelections.some((s) => s.includeAll)) return out;
  const planned = new Set(includedIds(plan).map(normalizeControlIdKey));
  const stateOf = requirementStateResolver(index, ssp.importProfile?.href, ssp.backMatter);
  for (const { controlId } of ssp.controlImplementation?.implementedRequirements ?? []) {
    if (planned.has(normalizeControlIdKey(controlId))) continue;
    const { state, control } = stateOf(controlId);
    if (state === 'required' && control) out.set(controlId, control);
  }
  return out;
}

/** `plan` with these controls of the SSP added, their information by precedence (ADR-0057 §2). */
export function withAddedControls(
  plan: AssessmentPlan,
  controlIds: readonly string[],
  ssp: SystemSecurityPlan,
  index: CatalogIndex,
): AssessmentPlan {
  const addable = addableControls(plan, ssp, index);
  const added = controlIds.flatMap((id) => {
    const control = addable.get(id);
    if (!control) return [];
    const { parts, source } = partsFromSources(index, control);
    return [localObjective(id, parts, source)];
  });
  if (added.length === 0) return plan;
  const [first = {}, ...rest] = plan.reviewedControls.controlSelections;
  const includeControls = [...(first.includeControls ?? []), ...added.map((o) => ({ controlId: o.controlId }))];
  return {
    ...plan,
    reviewedControls: { ...plan.reviewedControls, controlSelections: [{ ...first, includeControls }, ...rest] },
    localDefinitions: {
      ...plan.localDefinitions,
      objectivesAndMethods: [...(plan.localDefinitions?.objectivesAndMethods ?? []), ...added],
    },
  };
}

/** A copy of `plan` without the control (reviewed controls and its local objective). The last
 * control cannot be removed — OSCAL requires one; the caller disables that. */
export function withoutRow(plan: AssessmentPlan, controlId: string): AssessmentPlan {
  const next = structuredClone(plan);
  for (const s of next.reviewedControls.controlSelections) {
    if (s.includeControls)
      s.includeControls = s.includeControls.filter((c) => c.controlId !== controlId);
  }
  const list = next.localDefinitions?.objectivesAndMethods;
  if (list)
    next.localDefinitions!.objectivesAndMethods = list.filter((o) => o.controlId !== controlId);
  return next;
}

/** The default method list for a manual row of a control that has none (EXAMINE). */
export const DEFAULT_ROW_METHODS = methodsForActionWord(undefined);
