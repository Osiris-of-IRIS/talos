// Decision IDs: ADR-0110.
import { GOALS, type Goal, type Need } from '@/models/businessProcess';
import { useI18n } from '@/shared/i18n';

/** Goals in one line, such as "Confidentiality: high". */
export function useGoalText(): (needs: Partial<Record<Goal, Need>>) => string {
  const { t } = useI18n();
  return (needs) => GOALS.flatMap((g) => (needs[g] ? [`${t(`attribute_${g}`)}: ${t(`need_${needs[g]}`)}`] : [])).join(', ');
}
