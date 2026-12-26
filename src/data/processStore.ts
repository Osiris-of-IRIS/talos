/**
 * The business processes and the impact of information types in the browser database (ADR-0110 §1). Every change is one transaction over
 * both stores, on what is stored now. Programs cannot read them (ADR-0092). Decision IDs: ADR-0110, ADR-0004.
 */
import { create } from 'zustand';
import { UserError } from '@/models/appMessage';
import type { WorkspaceLoadMode } from '@/models/assetWorkspaceMerge';
import { byOrder, informationKey, mergeProcessData, withCsvProcesses, type BusinessProcess, type Goal, type ImpactLevel, type InformationRating, type ProcessData } from '@/models/businessProcess';
import { logger } from '@/shared/logger';
import { getDb } from './db';

/** What the pages show; `null` before it was read. */
export const useProcessData = create<{ data: ProcessData | null }>(() => ({ data: null }));

const show = (data: ProcessData): ProcessData => {
  const sorted = { processes: byOrder(data.processes), ratings: data.ratings };
  useProcessData.setState({ data: sorted });
  return sorted;
};

export async function loadProcessData(): Promise<ProcessData> {
  const db = await getDb();
  const [processes, ratings] = await Promise.all([db.getAll('businessProcesses'), db.getAll('informationRatings')]);
  return show({ processes, ratings });
}

export async function changeProcessData(change: (data: ProcessData) => ProcessData): Promise<ProcessData> {
  const start = performance.now();
  const tx = (await getDb()).transaction(['businessProcesses', 'informationRatings'], 'readwrite');
  const [processes, ratings] = [tx.objectStore('businessProcesses'), tx.objectStore('informationRatings')];
  const before = { processes: await processes.getAll(), ratings: await ratings.getAll() };
  const next = change(before);
  const [stay, rated] = [new Set(next.processes.map((p) => p.uuid)), new Set(next.ratings.map((r) => r.key))];
  await Promise.all([
    ...before.processes.filter((p) => !stay.has(p.uuid)).map((p) => processes.delete(p.uuid)),
    ...before.ratings.filter((r) => !rated.has(r.key)).map((r) => ratings.delete(r.key)),
    ...next.processes.map((p) => processes.put(p)),
    ...next.ratings.map((r) => ratings.put(r)),
    tx.done,
  ]);
  logger.info('Business processes saved', ['ADR-0110'], { processes: next.processes.length, ratings: next.ratings.length, durationMs: Math.round(performance.now() - start) });
  return show(next);
}

/** Adds the process or takes the place of the one with its uuid. @throws UserError when another one has its id. */
export const saveProcess = (process: BusinessProcess): Promise<ProcessData> =>
  changeProcessData(({ processes, ratings }) => {
    if (processes.some((p) => p.id === process.id && p.uuid !== process.uuid)) throw new UserError('process-id-twice', { ids: process.id }, `Used more than once: ${process.id}`);
    return { ratings, processes: [...processes.filter((p) => p.uuid !== process.uuid), process] };
  });

export const removeProcess = (uuid: string): Promise<ProcessData> => changeProcessData((d) => ({ ...d, processes: d.processes.filter((p) => p.uuid !== uuid) }));

/** Sets one level of an information type, or takes it out. A type without any level is forgotten. */
export const setImpact = (name: string, goal: Goal, level: ImpactLevel | undefined): Promise<ProcessData> =>
  changeProcessData(({ processes, ratings }) => {
    const key = informationKey(name);
    const impact = { ...ratings.find((r) => r.key === key)?.impact };
    if (level) impact[goal] = level;
    else delete impact[goal];
    return { processes, ratings: [...ratings.filter((r) => r.key !== key), ...(Object.keys(impact).length > 0 ? [{ key, name, impact }] : [])] };
  });

export async function importProcesses(incoming: readonly BusinessProcess[]): Promise<{ added: number; changed: number }> {
  let counts = { added: 0, changed: 0 };
  await changeProcessData((d) => {
    const { processes, ...rest } = withCsvProcesses(d.processes, incoming);
    counts = rest;
    return { ...d, processes };
  });
  return counts;
}

export const addProcessData = (incoming: ProcessData, mode: WorkspaceLoadMode = 'merge'): Promise<ProcessData> => changeProcessData((d) => mergeProcessData(d, incoming, mode));

export const ratingsByKey = (ratings: readonly InformationRating[]): Map<string, InformationRating> => new Map(ratings.map((r) => [r.key, r]));
