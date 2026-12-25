// Names of BSI's elementary threats, for the filter and the risk analysis. Decision IDs: ADR-0097, ADR-0103, ADR-0039.
import { useEffect, useRef, useState } from 'react';
import { loadThreatCatalog } from '@/data/threatCatalogLoader';
import { useI18n } from '@/shared/i18n';
import { errorMessage } from '@/shared/messages';
import { useToast } from '@/shared/toast';
import { upstreamWarningMessage } from '@/shared/upstreamMessages';

/** BSI's names of the threats, loaded on demand; a failure is said, and the next call tries again (ADR-0039). */
export function useThreatTitles(): { titles: ReadonlyMap<string, string>; load: () => void } {
  const { t } = useI18n();
  const { showToast } = useToast();
  const [titles, setTitles] = useState<ReadonlyMap<string, string>>(new Map());
  const state = useRef<'open' | 'loading' | 'done'>('open');
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  function load() {
    if (state.current !== 'open') return;
    state.current = 'loading';
    void loadThreatCatalog()
      .then((loaded) => {
        state.current = 'done';
        if (!mounted.current) return;
        setTitles(new Map(loaded.rows.map((row) => [row.id, row.title])));
        const warning = upstreamWarningMessage(t, loaded);
        if (warning) showToast(warning, 'warning');
      })
      .catch((e: unknown) => {
        state.current = 'open';
        // The ids can still be chosen, so this is no error.
        if (mounted.current) showToast(errorMessage(t, e), 'warning');
      });
  }
  return { titles, load };
}
