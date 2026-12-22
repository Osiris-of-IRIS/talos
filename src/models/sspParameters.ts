/**
 * SSP parameter values per by-component (ADR-0051 §6/§7). Pure and immutable; never returns an
 * empty `set-parameters` array (it returns `undefined` instead) so the export stays schema-valid.
 * Decision IDs: ADR-0051, ADR-0040.
 */
import type { Parameter } from './control';

export type SetParameterList = readonly {
  readonly paramId: string;
  readonly values?: readonly string[];
}[];
type MutableList = { paramId: string; values?: string[] }[];

export function getSetParameterValues(
  list: SetParameterList | undefined,
  paramId: string,
): string[] {
  return [...(list?.find((sp) => sp.paramId === paramId)?.values ?? [])];
}

/** `list` with `paramId` set to `values` (blank values dropped); an empty result → `undefined`. */
export function withSetParameterValues(
  list: SetParameterList | undefined,
  paramId: string,
  values: string[],
): MutableList | undefined {
  const clean = values.map((v) => v.trim()).filter(Boolean);
  const next: MutableList = (list ?? []).map((sp) => ({
    ...sp,
    values: sp.values ? [...sp.values] : undefined,
  }));
  const i = next.findIndex((sp) => sp.paramId === paramId);
  if (clean.length === 0) {
    if (i >= 0) next.splice(i, 1);
  } else if (i >= 0) next[i] = { ...next[i]!, values: clean };
  else next.push({ paramId, values: clean });
  for (const sp of next) if (sp.values === undefined) delete sp.values;
  return next.length ? next : undefined;
}

export type ParamEditState =
  /** Already has a value (profile or catalog): read-only in the SSP (PO Q3). */
  | { mode: 'fixed'; values: string[] }
  | { mode: 'choice-one'; choices: string[] }
  | { mode: 'choice-many'; choices: string[] }
  | { mode: 'text' };

/** How an SSP by-component may set `param` (the param as resolved through the import profile). */
export function paramEditState(param: Parameter): ParamEditState {
  if (param.values?.length) return { mode: 'fixed', values: [...param.values] };
  const choices = param.select?.choice ?? [];
  if (choices.length) {
    return param.select?.howMany === 'one-or-more'
      ? { mode: 'choice-many', choices: [...choices] }
      : { mode: 'choice-one', choices: [...choices] };
  }
  return { mode: 'text' };
}

export type ParamChoiceProblem = 'not-a-choice' | 'too-many-values';

/** Whether `values` fit the param's choices (none when the param has no choices). */
export function paramChoiceProblem(
  param: Parameter,
  values: readonly string[],
): ParamChoiceProblem | undefined {
  const choices = param.select?.choice ?? [];
  if (choices.length === 0 || values.length === 0) return undefined;
  if (values.some((v) => !choices.includes(v))) return 'not-a-choice';
  if (param.select?.howMany !== 'one-or-more' && values.length > 1) return 'too-many-values';
  return undefined;
}
