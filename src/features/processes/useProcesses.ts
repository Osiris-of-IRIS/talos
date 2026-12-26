// Decision IDs: ADR-0110.
import { useEffect } from 'react';
import { loadProcessData, useProcessData } from '@/data/processStore';
import { useAssetsStore } from '@/features/assets/store';
import { useI18n } from '@/shared/i18n';
import { errorMessage } from '@/shared/messages';
import { useToast } from '@/shared/toast';

/** Reads processes and assets for a page. */
export function useProcesses() {
  const { t } = useI18n();
  const { showToast } = useToast();
  const data = useProcessData((s) => s.data);
  const { assets, load } = useAssetsStore();
  useEffect(() => {
    Promise.all([loadProcessData(), load()]).catch((e: unknown) => showToast(errorMessage(t, e), 'error'));
    // Once: a new language does not read again.
  }, [load, showToast]); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, assets };
}
