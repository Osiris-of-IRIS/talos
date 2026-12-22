// Compliance of an editor's unsaved draft, below its save button (ADR-0040); nothing when the badge would be
// hidden (ADR-0066). Decision IDs: ADR-0040, ADR-0066.
import type { ComplianceReport } from '@/models/compliance';
import { useI18n } from '@/shared/i18n';
import { useUserSettings } from '@/shared/useUserSettings';
import { ComplianceBadge } from './ComplianceBadge';
import { showsCompliance } from './showsCompliance';

export function DraftCompliancePanel({ report, title }: { report: ComplianceReport | undefined; title: string }) {
  const { t } = useI18n();
  const { expert } = useUserSettings();
  if (!showsCompliance(report, expert.showOscalDetails)) return null;
  return (
    <p data-testid="compliance-panel">
      <ComplianceBadge report={report} title={title} /> <small>{t('compliance_panel_draft_note')}</small>
    </p>
  );
}
