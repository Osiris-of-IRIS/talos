/**
 * OSCAL profile model — extends the shared OscalArtifact base with the profile body
 * (control tailoring: import/select/exclude, merge strategy, parameter/control modification).
 * Decision IDs: ADR-0003, ADR-0032.
 *
 * Typed for lossless round-trip of the full NIST OSCAL v1.2.3 shape. `merge` (incl. custom groups)
 * and `modify.alters` are fully typed since ADR-0047 §6 (edited via `profileTailoring.ts`); fields
 * the editor doesn't expose (`matching`) stay `unknown` passthrough — the envelope codec
 * (envelope.ts) is generic key-casing only, so either round-trips exactly (ADR-0032 §1).
 */
import type { OscalArtifact, Prop, Link, MarkupLine, MarkupMultiline } from './oscalBase';
import type { Parameter, ParameterConstraint, ParameterGuideline, Part } from './control';

export interface SelectControlById {
  withChildControls?: 'yes' | 'no';
  withIds?: string[];
  /** Pattern-based selection — typed as passthrough only, not editor-supported (ADR-0032 §1). */
  matching?: unknown[];
}

export interface ProfileImport {
  href: string;
  /** Presence (an empty object) means "include every control from this source." */
  includeAll?: Record<string, never>;
  includeControls?: SelectControlById[];
  excludeControls?: SelectControlById[];
}

export type InclusionSpec = { mode: 'all' } | { mode: 'byId'; ids: string[] };

/**
 * The only place allowed to set `includeAll`/`includeControls` on an import — `includeAll`'s
 * presence and `includeControls`'s presence are OSCAL-mutually-exclusive (ADR-0032 §1), and
 * nothing in the type above enforces that; every mutation site (the editor's mode toggle/id
 * pickers, the Profile Creation Assistant's create step) funnels through this so a future call
 * site can't produce an import with both set, or neither.
 */
export function applyInclusion(imp: ProfileImport, spec: InclusionSpec): void {
  if (spec.mode === 'all') {
    imp.includeAll = {};
    delete imp.includeControls;
  } else {
    delete imp.includeAll;
    imp.includeControls = [{ withIds: spec.ids }];
  }
}

/** The only place allowed to set/clear `excludeControls` — `undefined` clears it (the "exclude
 * specific controls" checkbox off), an array (possibly empty) sets it. Independent of
 * `includeAll`/`includeControls` (OSCAL allows excluding from either inclusion mode). */
export function applyExclusion(imp: ProfileImport, ids: string[] | undefined): void {
  if (ids === undefined) delete imp.excludeControls;
  else imp.excludeControls = [{ withIds: ids }];
}

export type CombineMethod = 'use-first' | 'merge' | 'keep';
export type MergeStructure = 'as-is' | 'flat' | 'custom';

/** OSCAL `insert-controls`: which resolved controls a custom group (or the custom root) holds. */
export interface InsertControls {
  order?: 'keep' | 'ascending' | 'descending';
  includeAll?: Record<string, never>;
  includeControls?: SelectControlById[];
  excludeControls?: SelectControlById[];
}

/** A `merge.custom` group (ADR-0047 §6). */
export interface ProfileGroup {
  id?: string;
  class?: string;
  title: MarkupLine;
  params?: Parameter[];
  props?: Prop[];
  links?: Link[];
  parts?: Part[];
  groups?: ProfileGroup[];
  insertControls?: InsertControls[];
}

export interface CustomMerge {
  groups?: ProfileGroup[];
  insertControls?: InsertControls[];
}

export interface Merge {
  /** Kept as imported; TALOS never writes it (1.2.3: an empty object only, ADR-0047 §6). */
  combine?: { method?: CombineMethod };
  /** OSCAL choice: exactly one of `asIs` / `flat` / `custom` (ADR-0047 §6). */
  flat?: Record<string, never>;
  asIs?: boolean;
  custom?: CustomMerge;
}

export interface ProfileParameterSelection {
  howMany?: 'one' | 'one-or-more';
  choice?: string[];
}

export interface ProfileSetParameter {
  paramId: string;
  class?: string;
  dependsOn?: string;
  props?: Prop[];
  links?: Link[];
  label?: MarkupLine;
  usage?: MarkupMultiline;
  constraints?: ParameterConstraint[];
  guidelines?: ParameterGuideline[];
  values?: string[];
  select?: ProfileParameterSelection;
  remarks?: MarkupMultiline;
}

export interface AlterRemove {
  byName?: string;
  byClass?: string;
  byId?: string;
  byItemName?: string;
  byNs?: string;
}

export type AlterPosition = 'before' | 'after' | 'starting' | 'ending';

export interface AlterAdd {
  position?: AlterPosition;
  byId?: string;
  title?: MarkupLine;
  params?: Parameter[];
  props?: Prop[];
  links?: Link[];
  parts?: Part[];
}

/** OSCAL `alter`: surgery on one control of the resolved set (ADR-0047 §6). */
export interface Alter {
  controlId: string;
  removes?: AlterRemove[];
  adds?: AlterAdd[];
}

export interface Modify {
  setParameters?: ProfileSetParameter[];
  alters?: Alter[];
}

/** The merge block every profile TALOS authors gets (ADR-0032 §5) — v1 always merges as-is. */
export const AS_IS_MERGE: Merge = { asIs: true };

export interface Profile extends OscalArtifact {
  imports: ProfileImport[];
  merge?: Merge;
  modify?: Modify;
}
