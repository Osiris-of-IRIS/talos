// The name of an assessment method. Decision IDs: ADR-0068, ADR-0058, ADR-0012.
import { ASSESSMENT_METHODS } from '@/models/assessmentObjectives';
import { useI18n } from '@/shared/i18n';

/** Methods TALOS has a name for are translated, others shown as written. */
export function useMethodLabel() {
  const { t } = useI18n();
  return (method: string) =>
    method === 'UNKNOWN' ? t('ap_method_unknown') : (ASSESSMENT_METHODS as readonly string[]).includes(method) ? t(`ap_method_${method.toLowerCase()}`) : method;
}
