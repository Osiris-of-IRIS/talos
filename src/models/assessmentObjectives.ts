/**
 * Assessment objectives and methods of a control (ADR-0057; PO 2026-12-20). OSCAL describes them as
 * control parts: `assessment-objective` (what to determine) and `assessment-method` (how, with a
 * `method` prop EXAMINE / INTERVIEW / TEST in the RMF namespace) — BSI datamodel §2.7, where the
 * former name `objective` is still read. None of BSI's catalogs carries them yet, so TALOS generates
 * them where they are missing:
 *  - the objective is the control's statement, its parameters resolved;
 *  - the method follows the type of the statement's BSI action word (ADR-0057 §3): policy → EXAMINE,
 *    process-procedure → EXAMINE + INTERVIEW, software → TEST, hardware → TEST + EXAMINE; no action
 *    word or an unknown one → EXAMINE.
 * Generated parts carry the TALOS prop `generated-by` (`action-word` | `default`) and always rank
 * below authored ones. Pure. Decision IDs: ADR-0057, ADR-0044, ADR-0050, ADR-0053.
 */
import type { Control, Part } from './control';
import type { Alter, AlterAdd, Modify } from './profile';
import type { Prop } from './oscalBase';
import { getStatementProse, toSegments } from './controlDisplay';
import { TALOS_PROP, getTalosProp, withTalosProp } from './talosProps';
import actionWordTypes from '@/data/bsiActionWordTypes.json';

export const OBJECTIVE_PART = 'assessment-objective';
export const METHOD_PART = 'assessment-method';
/** Pre-1.0.1 name of `assessment-objective`, still read (BSI datamodel §2.7). */
const LEGACY_OBJECTIVE_PART = 'objective';
/** Namespace of the `method` prop on `assessment-method` (BSI datamodel §2.7, NIST SP 800-53A). */
export const RMF_NS = 'http://csrc.nist.gov/ns/rmf';

export const ASSESSMENT_METHODS = ['EXAMINE', 'INTERVIEW', 'TEST'] as const;
export type AssessmentMethod = (typeof ASSESSMENT_METHODS)[number];

export type GeneratedBy = 'action-word' | 'default';

const METHODS_BY_TYPE: Record<string, AssessmentMethod[]> = {
  policy: ['EXAMINE'],
  'process-procedure': ['EXAMINE', 'INTERVIEW'],
  software: ['TEST'],
  hardware: ['TEST', 'EXAMINE'],
};
const DEFAULT_METHODS: AssessmentMethod[] = ['EXAMINE'];
const ACTION_WORD_TYPES = (actionWordTypes as { types: Record<string, string> }).types;

export const isObjective = (p: Part) => p.name === OBJECTIVE_PART || p.name === LEGACY_OBJECTIVE_PART;
export const isMethod = (p: Part) => p.name === METHOD_PART;
export const isAssessmentPart = (p: Part) => isObjective(p) || isMethod(p);
export const isGenerated = (p: Part) => getTalosProp(p.props, TALOS_PROP.generatedBy) !== undefined;

/** The BSI action word of the control's statement (`action_word` prop, any namespace). */
export function controlActionWord(control: Control): string | undefined {
  const statement = control.parts?.find((p) => p.name === 'statement');
  return statement?.props?.find((p) => p.name === 'action_word')?.value?.trim() || undefined;
}

export function methodsForActionWord(word: string | undefined): AssessmentMethod[] {
  const type = word ? ACTION_WORD_TYPES[word] : undefined;
  return [...(type ? (METHODS_BY_TYPE[type] ?? DEFAULT_METHODS) : DEFAULT_METHODS)];
}

/** The control's own (top-level) objective and method parts that a person or BSI wrote. */
export function authoredAssessmentParts(control: Control): Part[] {
  return (control.parts ?? []).filter((p) => isAssessmentPart(p) && !isGenerated(p));
}

/** The control's generated objective and method parts (e.g. added by a bootstrap profile). */
export function storedGeneratedAssessmentParts(control: Control): Part[] {
  return (control.parts ?? []).filter((p) => isAssessmentPart(p) && isGenerated(p));
}

/** Methods named by the `assessment-method` parts among `parts`, in order, without duplicates. */
export function methodsOf(parts: readonly Part[]): string[] {
  const out: string[] = [];
  for (const p of parts.filter(isMethod)) {
    for (const prop of p.props ?? []) {
      if (prop.name === 'method' && !out.includes(prop.value)) out.push(prop.value);
    }
  }
  return out;
}

/** The prose of the objective parts among `parts` (nested objectives included), joined by blank lines. */
export function objectiveProse(parts: readonly Part[]): string {
  const texts: string[] = [];
  const walk = (list: readonly Part[]) => {
    for (const p of list) {
      if (!isObjective(p)) continue;
      if (p.prose) texts.push(p.prose);
      walk(p.parts ?? []);
    }
  };
  walk(parts);
  return texts.join('\n\n');
}

/** What has to be determined one by one: the innermost objectives, each with the text above it. An id is '' when the part has none. */
export function leafObjectives(parts: readonly Part[]): { id: string; text: string }[] {
  const walk = (list: readonly Part[], above: string[]): { id: string; text: string }[] =>
    list.filter(isObjective).flatMap((part) => {
      const texts = part.prose ? [...above, part.prose] : above;
      const inner = walk(part.parts ?? [], texts);
      return inner.length > 0 ? inner : [{ id: part.id ?? '', text: texts.join(' ') }];
    });
  return walk(parts, []);
}

/** The statement as plain text, parameters replaced by their values (or labels). */
export function statementText(control: Control): string {
  return toSegments(getStatementProse(control), control.params)
    .map((s) => (s.type === 'param' ? s.text.replace(/^< | >$/g, '') : s.text))
    .join('');
}

const mark = (props: readonly Prop[] | undefined, by: GeneratedBy) =>
  withTalosProp(props, TALOS_PROP.generatedBy, by);

/** A method part for `method`, as BSI's datamodel writes it. */
export function methodPart(id: string, method: string, props?: Prop[]): Part {
  return {
    id,
    name: METHOD_PART,
    props: [{ name: 'method', ns: RMF_NS, value: method }, ...(props ?? [])],
  };
}

/** Generated objective + one method part per method, all marked (ids `<control-id>_obj`, `_asm-<method>`). */
export function generatedAssessmentParts(control: Control): Part[] {
  const word = controlActionWord(control);
  const by: GeneratedBy = word && ACTION_WORD_TYPES[word] ? 'action-word' : 'default';
  const objective: Part = {
    id: `${control.id}_obj`,
    name: OBJECTIVE_PART,
    props: mark(undefined, by),
    prose: statementText(control),
  };
  const methods = methodsForActionWord(word).map((m) =>
    methodPart(`${control.id}_asm-${m.toLowerCase()}`, m, mark(undefined, by)),
  );
  return [objective, ...methods];
}

/** `adds` without the generated assessment parts; adds left with nothing are dropped. */
function stripGenerated(adds: readonly AlterAdd[] | undefined): AlterAdd[] {
  const out: AlterAdd[] = [];
  for (const add of adds ?? []) {
    const parts = add.parts?.filter((p) => !(isAssessmentPart(p) && isGenerated(p)));
    const next: AlterAdd = { ...add };
    if (parts && parts.length > 0) next.parts = parts;
    else delete next.parts;
    const hasContent = next.parts || next.params || next.props || next.links || next.title;
    if (hasContent) out.push(next);
  }
  return out;
}

/**
 * A bootstrap profile's `modify` with the generated assessment parts refreshed (ADR-0057 §4): every
 * earlier generated part is removed, then each control of `controls` without authored objectives gets
 * one `adds` (position `ending`) with freshly generated parts. Everything else in `modify` — the
 * user's own alters and set-parameters — is kept. Idempotent; does not mutate its input.
 */
export function withGeneratedAssessmentAlters(
  modify: Modify | undefined,
  controls: readonly Control[],
): Modify {
  const kept: Alter[] = [];
  for (const alter of modify?.alters ?? []) {
    const adds = stripGenerated(alter.adds);
    const next: Alter = { ...structuredClone(alter) };
    if (adds.length > 0) next.adds = structuredClone(adds);
    else delete next.adds;
    if (next.adds || next.removes?.length) kept.push(next);
  }
  for (const control of controls) {
    // Written in the catalog or by the user in this profile (ADR-0068 §2).
    if (authoredAssessmentParts(control).length > 0) continue;
    const own = kept.filter((a) => a.controlId === control.id).flatMap((a) => a.adds ?? []);
    if (own.some((add) => add.parts?.some(isAssessmentPart))) continue;
    const add: AlterAdd = { position: 'ending', parts: generatedAssessmentParts(control) };
    const existing = kept.find((a) => a.controlId === control.id);
    if (existing) existing.adds = [...(existing.adds ?? []), add];
    else kept.push({ controlId: control.id, adds: [add] });
  }
  const next: Modify = {
    ...(modify?.setParameters ? { setParameters: structuredClone(modify.setParameters) } : {}),
  };
  if (kept.length > 0) next.alters = kept;
  return next;
}
