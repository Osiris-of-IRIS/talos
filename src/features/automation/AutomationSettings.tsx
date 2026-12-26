// The tab "Automation" of the settings (ADR-0092): AI clients and assessment tools read what the user shares and propose changes; the user
// decides. Its own tabs are in the address too (`section`). Until a companion was connected it opens "Connect", unless a proposal waits
// (ADR-0106 §7). Decision IDs: ADR-0092, ADR-0047, ADR-0106.
import { useEffect, useState } from 'react';
import { useI18n } from '@/shared/i18n';
import { logger } from '@/shared/logger';
import { Tabs } from '@/shared/Tabs';
import { Connect } from './Connect';
import { Proposals } from './Proposals';
import { SharingChoice } from './SharingChoice';
import { Tools } from './Tools';
import { refreshAutomation, useAutomation } from './store';
import './automation.css';

function Sections() {
  const { t } = useI18n();
  const open = useAutomation((s) => s.proposals.filter((p) => p.state === 'open').length);
  const companion = useAutomation((s) => s.companion);
  // Decided once: connecting must not take the tab away.
  const [first] = useState(() => (companion === null && open === 0 ? 'connect' : 'proposals'));
  return (
    <Tabs
      param="section"
      ariaLabel={t('settings_tab_automation')}
      defaultTabId={first}
      tabs={[
        { id: 'proposals', label: t('auto_tab_proposals'), count: open, render: () => <Proposals /> },
        { id: 'connect', label: t('auto_tab_connect'), render: () => <Connect /> },
        { id: 'sharing', label: t('auto_tab_sharing'), render: () => <SharingChoice /> },
        { id: 'tools', label: t('auto_tab_tools'), render: () => <Tools /> },
      ]}
    />
  );
}

export function AutomationSettings() {
  const { t } = useI18n();
  const loaded = useAutomation((s) => s.loaded);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (loaded) return;
    refreshAutomation().catch((error: unknown) => {
      logger.warn('Proposals could not be read', ['ADR-0092'], { component: 'automation', error: String(error) });
      setFailed(true);
    });
  }, [loaded]);
  return loaded || failed ? <Sections /> : <p>{t('common_loading')}</p>;
}
