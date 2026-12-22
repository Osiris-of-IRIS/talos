/**
 * Editing assessment information (ADR-0068 §1–§2): objective, methods, the instruction of a method (its
 * prose) and what it looks at (`assessment-objects`, BSI datamodel §2.7). The same functions serve an
 * assessment plan's local objectives and a profile's own parts. An edit changes only what it names;
 * sub-objectives, props and parts TALOS does not show are kept. Pure; inputs are not changed.
 * Decision IDs: ADR-0068, ADR-0057, ADR-0044.
 */
import type { Control, Part } from './control';
import type { AlterAdd, Profile } from './profile';
import {
  OBJECTIVE_PART,
  isAssessmentPart,
  isGenerated,
  isMethod,
  isObjective,
  methodPart,
  objectiveProse,
} from './assessmentObjectives';
import { TALOS_PROP, withoutTalosProp } from './talosProps';
import { normalizeModify } from './profileTailoring';

const OBJECTS_PART = 'assessment-objects';

export interface MethodEntry {
  /** Position among the parts, for `withMethodText`. */
  index: number;
  method: string;
  instruction: string;
  objects: string;
}

const methodName = (p: Part): string => p.props?.find((x) => x.name === 'method')?.value ?? '';

export function methodEntries(parts: readonly Part[]): MethodEntry[] {
  return parts.flatMap((p, index) =>
    isMethod(p)
      ? [
          {
            index,
            method: methodName(p),
            instruction: p.prose ?? '',
            objects: (p.parts ?? []).flatMap((x) => (x.name === OBJECTS_PART && x.prose ? [x.prose] : [])).join('\n\n'),
          },
        ]
      : [],
  );
}

function idsOf(parts: readonly Part[] | undefined, into = new Set<string>()): Set<string> {
  for (const p of parts ?? []) {
    if (p.id) into.add(p.id);
    idsOf(p.parts, into);
  }
  return into;
}

function freeId(id: string, taken: ReadonlySet<string>): string {
  if (!taken.has(id)) return id;
  let n = 2;
  while (taken.has(`${id}-${n}`)) n++;
  return `${id}-${n}`;
}

/** What a person edited is theirs: a copy without the "generated" marks. */
function authored(parts: readonly Part[]): Part[] {
  return parts.map((p) => {
    const { props, ...rest } = structuredClone(p);
    const kept = withoutTalosProp(props, TALOS_PROP.generatedBy);
    return kept.length > 0 ? { ...rest, props: kept } : rest;
  });
}

/** The objective's text. Sub-objectives are shown as part of it, so a new text replaces them. */
export function withObjectiveText(parts: readonly Part[], text: string, controlId: string): Part[] {
  const next = authored(parts);
  if (text === objectiveProse(parts) && next.some(isObjective)) return next;
  const first = next.find(isObjective) ?? { id: freeId(`${controlId}_obj`, idsOf(next)), name: OBJECTIVE_PART };
  const { parts: children, ...rest } = first;
  const others = (children ?? []).filter((c) => !isObjective(c));
  const objective: Part = { ...rest, name: OBJECTIVE_PART, prose: text, ...(others.length > 0 ? { parts: others } : {}) };
  return [objective, ...next.filter((p) => !isObjective(p))];
}

/** Switch a method on (an empty one is added unless there is one) or off. */
export function withMethod(parts: readonly Part[], method: string, on: boolean, controlId: string): Part[] {
  const next = authored(parts);
  if (!on) return next.filter((p) => !(isMethod(p) && methodName(p) === method));
  if (next.some((p) => isMethod(p) && methodName(p) === method)) return next;
  return [...next, methodPart(freeId(`${controlId}_asm-${method.toLowerCase()}`, idsOf(next)), method)];
}

/** Instruction and objects of the method part at `index`; an empty text removes the field. */
export function withMethodText(
  parts: readonly Part[],
  index: number,
  text: { instruction?: string; objects?: string },
): Part[] {
  const next = authored(parts);
  const part = next[index];
  if (!part || !isMethod(part)) return next;
  if (text.instruction !== undefined) {
    if (text.instruction) part.prose = text.instruction;
    else delete part.prose;
  }
  if (text.objects !== undefined) {
    const children = part.parts ?? [];
    const first = children.find((c) => c.name === OBJECTS_PART);
    const objects: Part[] = text.objects
      ? [{ ...(first ?? { ...(part.id ? { id: `${part.id}_objects` } : {}), name: OBJECTS_PART }), prose: text.objects }]
      : [];
    const kept = [...objects, ...children.filter((c) => c.name !== OBJECTS_PART)];
    if (kept.length > 0) part.parts = kept;
    else delete part.parts;
  }
  return next;
}

// ---- A profile's own parts (ADR-0068 §2) ---------------------------------------------------------

const isOwn = (p: Part) => isAssessmentPart(p) && !isGenerated(p);

/** The assessment parts this profile itself adds to the control (generated ones are not its own). */
export function ownAssessmentParts(profile: Profile, controlId: string): Part[] {
  return (profile.modify?.alters ?? [])
    .filter((a) => a.controlId === controlId)
    .flatMap((a) => a.adds ?? [])
    .filter((add) => !add.byId)
    .flatMap((add) => add.parts ?? [])
    .filter(isOwn);
}

/** Ids of the assessment parts an imported profile gave the control: ours take their place. */
function inheritedIds(imported: Control, catalog: Control | undefined): Set<string> {
  const fromCatalog = idsOf(catalog?.parts);
  return new Set(
    (imported.parts ?? []).filter((p) => isAssessmentPart(p) && p.id && !fromCatalog.has(p.id)).map((p) => p.id!),
  );
}

function withFreshIds(parts: readonly Part[], taken: Set<string>): Part[] {
  return parts.map((p) => {
    const next = { ...p };
    if (p.id) {
      next.id = freeId(p.id, taken);
      taken.add(next.id);
    }
    if (p.parts) next.parts = withFreshIds(p.parts, taken);
    return next;
  });
}

/**
 * `profile` with `parts` as its own assessment information for the control, replacing earlier own and
 * generated ones. `imported`: the control before this profile's changes; `catalog`: as in its catalog.
 * The catalog's parts stay; those of an imported profile are removed, else both would count.
 */
export function withOwnAssessmentParts(
  profile: Profile,
  imported: Control,
  catalog: Control | undefined,
  parts: readonly Part[],
): Profile {
  const next = withoutOwnAssessmentParts(profile, imported, catalog);
  const alters = ((next.modify ??= {}).alters ??= []);
  let alter = alters.find((a) => a.controlId === imported.id);
  if (!alter) alters.push((alter = { controlId: imported.id }));
  const inherited = inheritedIds(imported, catalog);
  if (inherited.size > 0) alter.removes = [...(alter.removes ?? []), ...[...inherited].map((byId) => ({ byId }))];
  const taken = idsOf((imported.parts ?? []).filter((p) => !p.id || !inherited.has(p.id)));
  alter.adds = [...(alter.adds ?? []), { position: 'ending', parts: withFreshIds(authored(parts), taken) }];
  return next;
}

/** `profile` without own or generated assessment parts for the control: its sources apply again. */
export function withoutOwnAssessmentParts(profile: Profile, imported: Control, catalog: Control | undefined): Profile {
  const next = structuredClone(profile);
  const inherited = inheritedIds(imported, catalog);
  for (const alter of next.modify?.alters ?? []) {
    if (alter.controlId !== imported.id) continue;
    alter.removes = alter.removes?.filter((r) => !(r.byId && inherited.has(r.byId)));
    alter.adds = alter.adds?.flatMap((add): AlterAdd[] => {
      if (add.byId || !add.parts?.some(isAssessmentPart)) return [add];
      const { parts, ...rest } = add;
      const kept = parts!.filter((p) => !isAssessmentPart(p));
      if (kept.length > 0) return [{ ...rest, parts: kept }];
      return rest.params || rest.props || rest.links || rest.title ? [rest] : [];
    });
    if (!alter.removes?.length) delete alter.removes;
    if (!alter.adds?.length) delete alter.adds;
  }
  return normalizeModify(next);
}
