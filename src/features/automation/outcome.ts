// What several reports about one control mean together (ADR-0104): rules of a scanner, or the objectives of the control. It failed if one
// did; it is satisfied only if nothing is missing. Everything reported is kept, the worst first. Pure. Decision IDs: ADR-0104, ADR-0092.
import type { ObjectiveRecord } from '@/data/assessmentResultsGeneration';

export type ReportedState = 'satisfied' | 'not-satisfied' | 'not-checked';
export interface Report {
  control: string;
  state: ReportedState;
  /** With "not-checked": why. */
  evidence: string;
  /** The objective of the control it is about; none: the control as a whole. */
  objective?: string;
  date?: string;
  method?: string;
}
export interface Outcome {
  state: ReportedState;
  evidence: string;
  date: string;
  methods: string[];
  /** Only for a control with several. */
  objectives?: ObjectiveRecord[];
}

const WORST_FIRST: readonly ReportedState[] = ['not-satisfied', 'not-checked', 'satisfied'];
const worstOf = (reports: readonly Pick<Report, 'state'>[]): ReportedState => WORST_FIRST.find((s) => reports.some((r) => r.state === s))!;
const methodsIn = (reports: readonly Report[]) => [...new Set(reports.flatMap((r) => r.method ?? []))];

/** `objectiveIds`: those the control has. If a report names one, the others have to be reported too. */
export function outcomeOf(reports: readonly Report[], objectiveIds: readonly string[]): Outcome {
  const today = new Date().toISOString().slice(0, 10);
  const isWhole = reports.some((r) => !r.objective);
  const missing = isWhole ? [] : objectiveIds.filter((id) => !reports.some((r) => r.objective === id));
  const all: Report[] = [...reports, ...missing.map((objective) => ({ control: '', state: 'not-checked' as const, evidence: 'Nothing was reported for it.', objective }))];
  const severalObjectives = objectiveIds.length > 1;
  const line = (r: Report) => `${r.state}${r.objective && severalObjectives ? ` (${r.objective})` : ''}: ${r.evidence}`;
  const reported = severalObjectives ? objectiveIds.filter((id) => reports.some((r) => r.objective === id)) : [];
  return {
    state: worstOf(all),
    evidence: all.length === 1 && !(all[0]!.objective && severalObjectives) ? all[0]!.evidence : WORST_FIRST.flatMap((s) => all.filter((r) => r.state === s).map(line)).join('\n\n'),
    date: reports.map((r) => r.date ?? today).sort().at(-1)!,
    methods: methodsIn(reports),
    ...(reported.length > 0
      ? {
          objectives: reported.map((id) => {
            const own = reports.filter((r) => r.objective === id);
            return { id, state: worstOf(own), evidence: own.length === 1 ? own[0]!.evidence : own.map(line).join('\n\n'), methods: methodsIn(own) };
          }),
        }
      : {}),
  };
}
