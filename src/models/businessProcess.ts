/**
 * Business processes with their protection need, and the impact of information types (ADR-0110; BSI 300-1, 2.5, 2.6 and annex 2; FIPS 199).
 * TALOS-internal data beside the asset list, no OSCAL: a CSV file for processes, a part of the environment file for both. Pure.
 * Decision IDs: ADR-0110.
 */
import { parseCommaList } from '@/data/commaList';
import { parseCsv } from '@/data/csvParse';
import { stringifyCsv } from '@/data/csvStringify';
import { UserError } from './appMessage';
import { requireField } from './asset';
import type { WorkspaceLoadMode } from './assetWorkspaceMerge';
import { isHighNeed } from './protectionNeed';

export const GOALS = ['confidentiality', 'integrity', 'availability'] as const;
export type Goal = (typeof GOALS)[number];
export type Need = 'normal' | 'high';
/** Impact of FIPS 199. */
export const IMPACT_LEVELS = ['low', 'moderate', 'high'] as const;
export type ImpactLevel = (typeof IMPACT_LEVELS)[number];

export interface BusinessProcess {
  uuid: string;
  /** What the organization calls it by, such as `GP-01`; used once. */
  id: string;
  name: string;
  /** A person, role or unit by name, as for an asset (ADR-0099 §5). */
  responsible: string;
  /** Purpose and result. */
  purpose: string;
  /** `assetId`s of what it needs directly. */
  assets: string[];
  informationTypes: string[];
  /** A goal that is absent was not decided. */
  needs: Partial<Record<Goal, { need: Need; reason: string }>>;
  /** Place in the order of work, from 1. */
  order?: number;
}

export interface InformationRating {
  /** `informationKey(name)`. */
  key: string;
  name: string;
  impact: Partial<Record<Goal, ImpactLevel>>;
}

export interface ProcessData {
  processes: BusinessProcess[];
  ratings: InformationRating[];
}

/** Information types are known by their name. */
export const informationKey = (name: string): string => name.normalize('NFC').trim().toLowerCase();

export const NEED_TEXT: Record<Need, string> = { normal: 'normal', high: 'hoch' };
/** What a file or an asset says; a word TALOS does not know counts as high, so nothing is left out by mistake (ADR-0098). */
export const needOf = (text: string | undefined): Need | undefined => (text?.trim() ? (isHighNeed(text) ? 'high' : 'normal') : undefined);

export type ProposedNeed = Partial<Record<Goal, { need: Need; from: string[] }>>;

/** `from`: the information types that ask for it. "Normal" only when every type is rated for the goal. */
export function proposedNeed({ informationTypes }: Pick<BusinessProcess, 'informationTypes'>, ratings: ReadonlyMap<string, InformationRating>): ProposedNeed {
  const result: ProposedNeed = {};
  if (informationTypes.length === 0) return result;
  for (const goal of GOALS) {
    const levels = informationTypes.map((name) => ({ name, level: ratings.get(informationKey(name))?.impact[goal] }));
    const high = levels.filter(({ level }) => level === 'moderate' || level === 'high');
    if (high.length > 0) result[goal] = { need: 'high', from: high.map((l) => l.name) };
    else if (levels.every(({ level }) => level)) result[goal] = { need: 'normal', from: levels.map((l) => l.name) };
  }
  return result;
}

export type Missing = 'responsible' | 'purpose' | 'assets' | 'need' | 'reason';

/** What BSI asks for and the process lacks (annex 2, 2.6). */
export function missingIn({ responsible, purpose, assets, needs }: BusinessProcess): Missing[] {
  const missing: [Missing, boolean][] = [
    ['responsible', !responsible.trim()],
    ['purpose', !purpose.trim()],
    ['assets', assets.length === 0],
    ['need', GOALS.some((g) => !needs[g])],
    ['reason', GOALS.some((g) => needs[g]?.need === 'high' && !needs[g].reason.trim())],
  ];
  return missing.flatMap(([name, is]) => (is ? [name] : []));
}

/** The need for each goal; one that was not decided is absent. */
export type NeedByGoal = Partial<Record<Goal, Need>>;
export const needByGoal = (needOfGoal: (goal: Goal) => Need | undefined): NeedByGoal => Object.fromEntries(GOALS.flatMap((g) => { const need = needOfGoal(g); return need ? [[g, need]] : []; }));

export const hasHighNeed = ({ needs }: Pick<BusinessProcess, 'needs'>): boolean => GOALS.some((g) => needs[g]?.need === 'high');

/** The order somebody gave, then a high need first, as BSI recommends (2.6). */
export const byOrder = (processes: readonly BusinessProcess[]): BusinessProcess[] =>
  [...processes].sort(
    (a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || Number(hasHighNeed(b)) - Number(hasHighNeed(a)) || a.id.localeCompare(b.id, undefined, { numeric: true }),
  );

const FILE = 'processes.csv';
const reasonColumn = (goal: Goal) => `${goal}-reason`;
const COLUMNS = ['id', 'name', 'responsible', 'purpose', 'assets', 'information-types', ...GOALS.flatMap((g) => [g, reasonColumn(g)]), 'order'];

const orderOf = (value: unknown): { order?: number } => {
  const order = Number(value);
  return Number.isInteger(order) && order > 0 ? { order } : {};
};

/** @throws UserError for a row without id or name, or an id that is used twice. */
export function parseProcessesCsv(text: string): BusinessProcess[] {
  const processes = parseCsv(text).map((row, i): BusinessProcess => ({
    uuid: globalThis.crypto.randomUUID(),
    id: requireField(row, 'id', FILE, i).trim(),
    name: requireField(row, 'name', FILE, i).trim(),
    responsible: row.responsible ?? '',
    purpose: row.purpose ?? '',
    assets: parseCommaList(row.assets ?? ''),
    informationTypes: parseCommaList(row['information-types'] ?? ''),
    needs: Object.fromEntries(GOALS.flatMap((g) => {
      const need = needOf(row[g]);
      return need ? [[g, { need, reason: row[reasonColumn(g)] ?? '' }]] : [];
    })),
    ...orderOf(row.order),
  }));
  const twice = processes.map((p) => p.id).filter((id, i, all) => all.indexOf(id) !== i);
  if (twice.length > 0) {
    const ids = [...new Set(twice)].join(', ');
    throw new UserError('process-id-twice', { ids }, `Used more than once: ${ids}`);
  }
  return processes;
}

export const serializeProcessesCsv = (processes: readonly BusinessProcess[]): string =>
  stringifyCsv(COLUMNS, processes.map((p) => ({
    id: p.id,
    name: p.name,
    responsible: p.responsible,
    purpose: p.purpose,
    assets: p.assets.join(', '),
    'information-types': p.informationTypes.join(', '),
    ...Object.fromEntries(GOALS.flatMap((g) => [[g, p.needs[g] ? NEED_TEXT[p.needs[g].need] : ''], [reasonColumn(g), p.needs[g]?.reason ?? '']])),
    order: p.order ? String(p.order) : '',
  })));

/** Those with a known id take the place of the old ones, the others are added; nothing is removed. */
export function withCsvProcesses(current: readonly BusinessProcess[], incoming: readonly BusinessProcess[]): { processes: BusinessProcess[]; added: number; changed: number } {
  const byId = new Map(incoming.map((p) => [p.id, p]));
  const known = new Set(current.map((p) => p.id));
  const added = incoming.filter((p) => !known.has(p.id));
  return {
    processes: [...current.map((p) => ({ ...(byId.get(p.id) ?? p), uuid: p.uuid })), ...added],
    added: added.length,
    changed: incoming.length - added.length,
  };
}

const textOf = (value: unknown): string => (typeof value === 'string' ? value : '');
const textsOf = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []);
const recordOf = (value: unknown): Record<string, unknown> => (value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {});

/** Reads what the environment file holds; what is not known is left out. @throws when it is no such file. */
export function parseProcessData(text: string): ProcessData {
  const { processes, ratings } = recordOf(JSON.parse(text));
  if (!Array.isArray(processes) || !Array.isArray(ratings)) throw new Error('Not a list of processes.');
  const read = processes.map((entry): BusinessProcess => {
    const p = recordOf(entry);
    const [uuid, id, name] = [textOf(p.uuid), textOf(p.id), textOf(p.name)];
    if (!uuid || !id || !name) throw new Error('A process has no uuid, id or name.');
    const needs = recordOf(p.needs);
    return {
      uuid, id, name,
      responsible: textOf(p.responsible),
      purpose: textOf(p.purpose),
      assets: textsOf(p.assets),
      informationTypes: textsOf(p.informationTypes),
      needs: Object.fromEntries(GOALS.flatMap((g) => {
        const { need, reason } = recordOf(needs[g]);
        return need === 'normal' || need === 'high' ? [[g, { need, reason: textOf(reason) }]] : [];
      })),
      ...orderOf(p.order),
    };
  });
  return {
    processes: read,
    ratings: ratings.map((entry): InformationRating => {
      const { name, impact } = recordOf(entry);
      if (!textOf(name).trim()) throw new Error('An information type has no name.');
      const levels = recordOf(impact);
      return {
        key: informationKey(textOf(name)),
        name: textOf(name),
        impact: Object.fromEntries(GOALS.flatMap((g) => (IMPACT_LEVELS.includes(levels[g] as ImpactLevel) ? [[g, levels[g] as ImpactLevel]] : []))),
      };
    }),
  };
}

/** `merge`: adds what is missing and leaves what is there, as for assets (ADR-0042 §3). */
export function mergeProcessData(current: ProcessData, incoming: ProcessData, mode: WorkspaceLoadMode): ProcessData {
  if (mode === 'replace') return incoming;
  const known = new Set(current.processes.flatMap((p) => [p.uuid, p.id]));
  const rated = new Set(current.ratings.map((r) => r.key));
  return {
    processes: [...current.processes, ...incoming.processes.filter((p) => !known.has(p.uuid) && !known.has(p.id))],
    ratings: [...current.ratings, ...incoming.ratings.filter((r) => !rated.has(r.key))],
  };
}
