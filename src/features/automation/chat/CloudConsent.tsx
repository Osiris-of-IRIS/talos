// Asked once before anything goes to a provider, be it by the chat or by programs of the companion (ADR-0116 §4): who gets what.
// Decision IDs: ADR-0116, ADR-0092.
import type { ReactNode } from 'react';
import { FaqHint } from '@/features/faq/FaqHint';
import { useWorkspaceSsps } from '@/features/shared/useWorkspaceSsps';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { Modal } from '@/shared/Modal';
import { useAutomation } from '../store';
import { recipientName, type Recipient } from './conversation';
import { confirmRecipient } from './store';

/** What is shared now, by name: a number would not remind anybody of what stands in it. */
function WhatIsShared() {
  const { t } = useI18n();
  const { all, ssps } = useAutomation((s) => s.sharing);
  const titles = useWorkspaceSsps().filter((r) => ssps.includes(r.uuid)).map((r) => r.artifact.metadata.title);
  if (all) return <p>{t('chat_consent_all')}</p>;
  if (titles.length === 0) return <p>{t('chat_consent_none')}</p>;
  return <p>{t('chat_consent_some', { titles: titles.sort((a, b) => a.localeCompare(b)).join(', ') })}</p>;
}

interface Props {
  about: Recipient;
  onYes: () => void;
  /** Closed without a choice, or "cancel". */
  onNo: () => void;
  /** A second way beside "cancel". */
  children?: ReactNode;
}
export function CloudConsent({ about, onYes, onNo, children }: Props) {
  const { t } = useI18n();
  const programs = about === 'programs';
  const provider = recipientName(about);
  return (
    <Modal open onClose={onNo} title={programs ? t('chat_consent_programs_title') : t('chat_consent_title', { provider })}>
      <div data-testid="chat-consent" data-about={about}>
        <p>{programs ? t('chat_consent_programs') : t('chat_consent_what', { provider })}</p>
        <WhatIsShared />
        <p>
          <Icon name="warning" /> {t('chat_consent_weak')}
        </p>
        {!programs && <p>{t(`chat_consent_${about}`)}</p>}
        <p>
          <FaqHint about="ai-providers" newTab />
        </p>
        <p className="chat-consent-buttons">
          <button
            type="button"
            data-testid="consent-yes"
            onClick={() => {
              confirmRecipient(about);
              onYes();
            }}
          >
            {programs ? t('chat_consent_programs_yes') : t('chat_consent_yes', { provider })}
          </button>
          {children}
          <button type="button" data-testid="consent-no" onClick={onNo}>
            {t('common_cancel')}
          </button>
        </p>
      </div>
    </Modal>
  );
}
