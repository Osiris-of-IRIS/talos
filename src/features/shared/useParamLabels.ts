// UI labels of the param renderer, from the de/en files (ADR-0051, ADR-0012).
import { useMemo } from 'react';
import { useI18n } from '@/shared/i18n';
import type { ParamLabels } from '@/models/paramResolution';

export function useParamLabels(): ParamLabels {
  const { t } = useI18n();
  return useMemo(
    () => ({
      oneOf: t('param_one_of'),
      oneOrMoreOf: t('param_one_or_more_of'),
      constraints: t('param_constraints'),
      guidelines: t('param_guidelines'),
      usage: t('param_usage'),
    }),
    [t],
  );
}
