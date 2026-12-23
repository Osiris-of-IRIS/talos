/**
 * The one next step the homepage suggests (ADR-0081 §3): first what is late or forgotten, then what the workflow lacks,
 * then what is unfinished. Pure. Decision IDs: ADR-0081.
 */
import type { PostureFigures } from '@/features/dashboard/posture';
import type { WorkspaceCounts } from './homeView';

export interface StepFacts {
  counts: WorkspaceCounts;
  assets: number;
  /** null while they are loaded. */
  figures: Pick<PostureFigures, 'implemented' | 'total' | 'assessed' | 'required' | 'open' | 'overdue' | 'unplanned'> | null;
}

export type StepId = 'library' | 'assets' | 'bootstrap' | 'overdue' | 'unplanned' | 'plan' | 'results' | 'open' | 'implement' | 'assess' | 'done';

export interface NextStep {
  id: StepId;
  to: string;
  /** How many of what the step is about. */
  count?: number;
}

const PLAN = '/assessment-plans/assistant';

/** null: it depends on figures that are not there yet. */
export function nextStep({ counts, assets, figures }: StepFacts): NextStep | null {
  const catalogs = (counts.catalog ?? 0) + (counts.profile ?? 0);
  if (!counts.systemSecurityPlan) {
    if (catalogs === 0) return { id: 'library', to: '/library' };
    return assets === 0 ? { id: 'assets', to: '/assets' } : { id: 'bootstrap', to: '/bootstrap', count: assets };
  }
  if (!figures) return null;
  if (figures.overdue > 0) return { id: 'overdue', to: '/poams', count: figures.overdue };
  if (figures.unplanned > 0) return { id: 'unplanned', to: '/assessment-results', count: figures.unplanned };
  if (catalogs === 0) return { id: 'library', to: '/library' };
  if (!counts.assessmentPlan) return { id: 'plan', to: PLAN };
  if (!counts.assessmentResults) return { id: 'results', to: '/assessment-plans' };
  if (figures.open > 0) return { id: 'open', to: '/poams', count: figures.open };
  if (figures.implemented < figures.total) return { id: 'implement', to: '/ssps', count: figures.total - figures.implemented };
  if (figures.assessed < figures.required) return { id: 'assess', to: PLAN, count: figures.required - figures.assessed };
  return { id: 'done', to: '/dashboard' };
}
