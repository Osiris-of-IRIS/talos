// Opens the findings of a BSI rules check after an import (ADR-0061 §5). It sits at the app root, next
// to the toasts: the check ends after the import, when the page that started it may be gone. Several
// imports queue. Without a provider (isolated component tests) nothing opens, like `useToast`.
// Only for OSCAL experts (ADR-0066). Decision IDs: ADR-0061, ADR-0066, ADR-0022.
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { loadUserSettings } from '@/data/userSettingsStore';
import type { IdentityImportResult } from '@/data/identityImport';
import type { BsiCheck } from '@/models/bsiFindings';
import { useI18n } from '@/shared/i18n';
import { Modal } from '@/shared/Modal';
import { useToast } from '@/shared/toast';
import { FindingsPanel } from './FindingsPanel';

type Announce = (result: IdentityImportResult) => Promise<void>;

const Context = createContext<Announce>(async () => {});

/** Call with an import's result; resolves when its check is done. */
export function useAnnounceBsiFindings(): Announce {
  return useContext(Context);
}

export function BsiFindingsProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const { showToast } = useToast();
  const [queue, setQueue] = useState<{ title: string; check: BsiCheck }[]>([]);
  const close = useCallback(() => setQueue((q) => q.slice(1)), []);

  const announce = useCallback<Announce>(
    async (result) => {
      const outcome = await result.bsiRules;
      if (!(await loadUserSettings()).expert.showOscalDetails) return; // stored all the same (ADR-0066)
      const title = result.incoming.title;
      if (outcome?.status === 'failed') showToast(t('bsi_rules_failed', { title }), 'warning');
      if (outcome?.status !== 'checked' || outcome.check.findings.length === 0) return;
      setQueue((q) => [...q, { title, check: outcome.check }]);
    },
    [showToast, t],
  );

  const current = queue[0];
  return (
    <Context.Provider value={announce}>
      {children}
      {current && (
        <Modal open onClose={close} title={t('bsi_rules_dialog_title', { title: current.title })}>
          <p>{t('bsi_rules_dialog_intro')}</p>
          <FindingsPanel key={`${current.title} ${current.check.checkedAt}`} check={current.check} />
        </Modal>
      )}
    </Context.Provider>
  );
}
