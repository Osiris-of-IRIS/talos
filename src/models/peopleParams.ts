/**
 * Parameters of controls that name people (ADR-0099 §3), so that TALOS can ask for them by practice or family.
 *
 * BSI has no property for them: the label names people ("eine zuständige Person oder Rolle"), and the action word says whether they
 * become responsible ("zuweisen", "autorisieren") or are only named (who is alerted, who may enter). NIST: the policy control of each
 * family has an official, recipients and a level. Pure, O(controls × parameters). Decision IDs: ADR-0099, ADR-0051.
 */
import type { Catalog } from './catalog';
import type { Control, Parameter } from './control';
import { controlActionWord } from './assessmentObjectives';
import { getControlLabel } from './controlDisplay';

/**
 * - `lead`: the tasks of a practice (`XXX.1.1.2`), or NIST's official of a family
 * - `roles`: GC.9.1.1, the list of all roles of the ISMS
 * - `officer`: GC.9.1.1.1, the information security officer
 * - `within`: responsible for a part of a practice
 * - `named`: people who are not responsible
 * - `recipients`, `level`: what NIST's policy controls ask for as well
 */
export type PeopleKind = 'lead' | 'roles' | 'officer' | 'within' | 'named' | 'recipients' | 'level';

export interface PeopleParam {
  kind: PeopleKind;
  control: Control;
  /** All that say the same; the first one stands in the statement. */
  paramIds: string[];
  /** What the control says for it. */
  label: string;
  /** Values to choose from (`level`). */
  choices?: string[];
}

const NAMES_PEOPLE = /person|rolle/i;
const MAKES_RESPONSIBLE = new Set(['zuweisen', 'autorisieren']);
const ALL_ROLES = 'GC.9.1.1';
const OFFICER = 'GC.9.1.1.1';
/** Who is responsible for data, which can differ from asset to asset (ADR-0099 §5). */
export const DATA_OWNER_CONTROL = 'ASST.2.1.1';
/** BSI's practices about the ISMS itself. They name nobody for their tasks: whoever is responsible for the ISMS is. */
const METHODOLOGY = new Set(['STM', 'UMS', 'PERF', 'VRB']);
const PRACTICE_TASKS = /^[A-Z]+\.1\.1\.2$/;
/** NIST's policy control of a family. PM-1 is about the plan of the whole programme and names nobody. */
const POLICY = /^(?!pm-)[a-z]{2}-1$/;

function bsiKind(label: string, responsible: boolean): PeopleKind {
  if (!responsible) return 'named';
  if (label === ALL_ROLES) return 'roles';
  if (label === OFFICER) return 'officer';
  return PRACTICE_TASKS.test(label) ? 'lead' : 'within';
}

const aggregates = (p: Parameter) => (p.props ?? []).filter((x) => x.name === 'aggregates').map((x) => x.value);

function policyParams(control: Control): PeopleParam[] {
  const params = control.params ?? [];
  const found = (kind: PeopleKind, param: Parameter | undefined, further: Partial<PeopleParam> = {}): PeopleParam[] =>
    param ? [{ kind, control, paramIds: [param.id, ...aggregates(param)], label: param.label ?? '', ...further }] : [];
  const level = params.find((p) => p.select?.choice?.some((c) => c.endsWith('-level')));
  return [
    ...found('lead', params.find((p) => p.label === 'official')),
    ...found('recipients', params.find((p) => p.label?.endsWith('personnel or roles'))),
    ...found('level', level, { choices: level?.select?.choice }),
  ];
}

export function peopleParamsOf(control: Control): PeopleParam[] {
  if (POLICY.test(control.id)) return policyParams(control);
  const word = controlActionWord(control);
  if (!word) return [];
  return (control.params ?? [])
    .filter((p) => NAMES_PEOPLE.test(p.label ?? ''))
    .map((p) => ({ kind: bsiKind(getControlLabel(control), MAKES_RESPONSIBLE.has(word)), control, paramIds: [p.id], label: p.label! }));
}

/** A practice of BSI or a family of NIST. */
export interface ResponsibilityRow {
  /** `GEB`, `AC`. */
  key: string;
  title: string;
  lead?: PeopleParam;
  officer?: PeopleParam;
  recipients?: PeopleParam;
  level?: PeopleParam;
  within: PeopleParam[];
  named: PeopleParam[];
}

/** The practice or family in a label: `GEB.7.1` → `GEB`, `AC-2` → `AC`. */
export const practiceKey = (label: string): string => label.split(/[.-]/)[0]!;

/** The titles of the top groups by their key. */
export function practiceTitles(catalogs: readonly Catalog[]): Map<string, string> {
  const titles = new Map<string, string>();
  for (const group of catalogs.flatMap((c) => c.groups ?? [])) {
    let first = group;
    while (!first.controls?.length && first.groups?.length) first = first.groups[0]!;
    const control = first.controls?.[0];
    const key = control && practiceKey(getControlLabel(control));
    if (key && !titles.has(key)) titles.set(key, group.title);
  }
  return titles;
}

/** What there is to assign, by practice or family, in the order of `controls`. */
export function responsibilityRows(controls: Iterable<Control>, titles: ReadonlyMap<string, string>): ResponsibilityRow[] {
  const rows = new Map<string, ResponsibilityRow>();
  for (const param of [...controls].flatMap(peopleParamsOf)) {
    const key = practiceKey(getControlLabel(param.control));
    const row = rows.get(key) ?? { key, title: titles.get(key) ?? key, within: [], named: [] };
    rows.set(key, row);
    if (param.kind === 'within' || param.kind === 'named') row[param.kind].push(param);
    else row[param.kind === 'roles' ? 'lead' : param.kind] = param;
  }
  const isms = [...rows.values()].find((r) => r.lead?.kind === 'roles');
  for (const row of isms ? [...rows.values()].filter((r) => METHODOLOGY.has(r.key)) : []) {
    isms!.within.push(...row.within);
    isms!.named.push(...row.named);
    rows.delete(row.key);
  }
  return [...rows.values()];
}
