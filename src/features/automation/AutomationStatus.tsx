// In the top bar while a program is connected or a proposal waits, on every page. Draws nothing otherwise. Decision IDs: ADR-0092.
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { logger } from '@/shared/logger';
import { refreshAutomation, useAutomation } from './store';

export function AutomationStatus() {
  const { t } = useI18n();
  const connected = useAutomation((s) => s.connected);
  const open = useAutomation((s) => s.proposals.filter((p) => p.state === 'open').length);
  useEffect(() => {
    const refresh = () => void refreshAutomation().catch((error: unknown) => logger.warn('Proposals could not be read', ['ADR-0092'], { component: 'automation', error: String(error) }));
    refresh();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, []);
  if (!connected && open === 0) return null;
  const label = [connected && t('auto_connected'), t('auto_open_proposals', { count: open })].filter(Boolean).join(' · ');
  return (
    <Link to="/settings?tab=automation&section=proposals" className="theme-toggle automation-status" data-connected={connected} data-testid="automation-status" aria-label={label} title={label}>
      <Icon name="automation" /> {open > 0 && open}
    </Link>
  );
}
