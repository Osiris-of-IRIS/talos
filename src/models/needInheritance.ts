/**
 * The protection need of the processes, passed on to their assets and along "runs on" and "located in" (ADR-0110 §4–§6). For each goal the
 * highest need counts; an asset that stays lower with a reason passes on "normal". Works out proposals and applies one; stores nothing.
 * O(processes × assets reached). Pure. Decision IDs: ADR-0110, ADR-0091.
 */
import { parseCommaList } from '@/data/commaList';
import { UserError } from './appMessage';
import { relatedIds, type Asset } from './asset';
import { GOALS, NEED_TEXT, needOf, type BusinessProcess, type Goal, type Need } from './businessProcess';
import { omit } from './omit';
import { isHighNeed } from './protectionNeed';

export interface NeedChange {
  asset: Asset;
  /** `raise`: it gets a high need it did not have. `lower`: it is higher than its processes ask for. `detail`: only says it per goal. */
  kind: 'raise' | 'lower' | 'detail';
  /** What it should say, for the goals a process decided. */
  needs: Partial<Record<Goal, Need>>;
  /** Ids of the processes that ask for the high need, else of all that need the asset. */
  processes: string[];
  /** The asset it comes from; absent when a process names this one. */
  via?: string;
}

interface Reached {
  needs: Partial<Record<Goal, Need>>;
  /** Goals that would be high if the asset did not stay lower. */
  held: Set<Goal>;
  high: Set<string>;
  all: Set<string>;
  via?: string;
}

const keptGoals = (asset: Asset): string[] => parseCommaList(asset.needKept ?? '');
const isKept = (asset: Asset, goal: Goal) => Boolean(asset.needReason?.trim()) && keptGoals(asset).includes(goal);

/** Everything the processes need, with the need that arrives there, in the order of `assets`. */
function reachedAssets(assets: readonly Asset[], processes: readonly BusinessProcess[]): { asset: Asset; reached: Reached }[] {
  const byId = new Map(assets.map((a) => [a.assetId, a]));
  const below = new Map(assets.map((a) => [a.assetId, [...relatedIds(a, 'runsOn'), ...relatedIds(a, 'locatedIn')].filter((id) => byId.has(id))]));
  const found = new Map<string, Reached>();
  type Step = { id: string; from?: string };

  for (const process of processes) {
    for (const goal of GOALS) {
      const need = process.needs[goal]?.need;
      if (!need) continue;
      const seen = new Set<string>();
      let queue: Step[] = process.assets.filter((id) => byId.has(id)).map((id) => ({ id }));
      // The high need first: where it stops at an asset that stays lower, "normal" goes on.
      for (const level of need === 'high' ? (['high', 'normal'] as const) : (['normal'] as const)) {
        const stopped: Step[] = [];
        for (let i = 0; i < queue.length; i++) {
          const { id, from } = queue[i]!;
          if (seen.has(id)) continue;
          seen.add(id);
          const reached = found.get(id) ?? { needs: {}, held: new Set(), high: new Set(), all: new Set(), via: from };
          found.set(id, reached);
          if (!from) delete reached.via;
          const held = level === 'high' && isKept(byId.get(id)!, goal);
          if (held) reached.held.add(goal);
          if (level === 'high' && !held) {
            reached.needs[goal] = 'high';
            reached.high.add(process.id);
          } else reached.needs[goal] ??= 'normal';
          reached.all.add(process.id);
          (held ? stopped : queue).push(...below.get(id)!.map((next) => ({ id: next, from: id })));
        }
        queue = stopped;
      }
    }
  }
  return assets.flatMap((asset) => {
    const reached = found.get(asset.assetId);
    return reached ? [{ asset, reached }] : [];
  });
}

/** What the assets should say but do not. */
export function needChanges(assets: readonly Asset[], processes: readonly BusinessProcess[]): NeedChange[] {
  return reachedAssets(assets, processes).flatMap(({ asset, reached }): NeedChange[] => {
    const { needs, high, all, via } = reached;
    const different = GOALS.filter((g) => needs[g] && needs[g] !== needOf(asset[g]));
    if (different.length === 0) return [];
    const raises = different.some((g) => needs[g] === 'high') && !isHighNeed(asset.securitySensitivityLevel);
    // Either a goal says more than its processes, or only the text does.
    const lowers =
      different.some((g) => needs[g] === 'normal' && needOf(asset[g]) === 'high') || (isHighNeed(asset.securitySensitivityLevel) && GOALS.every((g) => (needs[g] ?? needOf(asset[g])) === 'normal'));
    return [{ asset, kind: raises ? 'raise' : lowers ? 'lower' : 'detail', needs, processes: [...(high.size > 0 ? high : all)], ...(via ? { via } : {}) }];
  });
}

const levelAfter = (asset: Asset, lowered: boolean): string => {
  const goals = GOALS.map((g) => needOf(asset[g]));
  const text = asset.securitySensitivityLevel;
  if (goals.includes('high')) return isHighNeed(text) ? text : NEED_TEXT.high;
  return goals.every((n) => n === 'normal') && (lowered || !text.trim()) ? NEED_TEXT.normal : text;
};

/** The asset with the change. */
export function withNeedChange({ asset, needs, kind }: NeedChange): Asset {
  const next = { ...asset, ...Object.fromEntries(GOALS.flatMap((g) => (needs[g] ? [[g, NEED_TEXT[needs[g]]]] : []))) };
  return { ...next, securitySensitivityLevel: levelAfter(next, kind === 'lower') };
}

/** The asset stays as low as it is, for the goals that would become high. @throws UserError without a reason. */
export function keepLower({ asset, needs }: NeedChange, reason: string): Asset {
  if (!reason.trim()) throw new UserError('need-reason-missing', {}, 'A reason is missing.');
  const goals = GOALS.filter((g) => needs[g] === 'high' && needOf(asset[g]) !== 'high');
  const rest = GOALS.filter((g) => needs[g] === 'normal' && !asset[g]);
  return {
    ...asset,
    ...Object.fromEntries([...goals, ...rest].map((g) => [g, NEED_TEXT.normal])),
    needKept: [...new Set([...keptGoals(asset), ...goals])].join(', '),
    needReason: reason.trim(),
  };
}

export const takeBackKept = (asset: Asset): Asset => omit(asset, 'needKept', 'needReason');

/** Assets that stay lower than their processes ask for today. */
export const keptAssets = (assets: readonly Asset[], processes: readonly BusinessProcess[]): { asset: Asset; goals: Goal[]; reason: string }[] =>
  reachedAssets(assets, processes).flatMap(({ asset, reached: { held } }) => (held.size > 0 ? [{ asset, goals: GOALS.filter((g) => held.has(g)), reason: asset.needReason ?? '' }] : []));
