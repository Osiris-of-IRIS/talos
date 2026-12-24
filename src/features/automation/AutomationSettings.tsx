// The tab "Automation" of the settings (ADR-0092): AI clients and assessment tools read what the user shares and propose changes; the user
// decides. Its own tabs are in the address too (`section`). Decision IDs: ADR-0092, ADR-0047.
import { useI18n } from '@/shared/i18n';
import { Tabs } from '@/shared/Tabs';
import { Connect } from './Connect';
import { Proposals } from './Proposals';
import { SharingChoice } from './SharingChoice';
import { Tools } from './Tools';
import { useAutomation } from './store';
import './automation.css';

export function AutomationSettings() {
  const { t } = useI18n();
  const open = useAutomation((s) => s.proposals.filter((p) => p.state === 'open').length);
  return (
    <Tabs
      param="section"
      ariaLabel={t('settings_tab_automation')}
      tabs={[
        { id: 'proposals', label: t('auto_tab_proposals'), count: open, render: () => <Proposals /> },
        { id: 'connect', label: t('auto_tab_connect'), render: () => <Connect /> },
        { id: 'sharing', label: t('auto_tab_sharing'), render: () => <SharingChoice /> },
        { id: 'tools', label: t('auto_tab_tools'), render: () => <Tools /> },
      ]}
    />
  );
}
