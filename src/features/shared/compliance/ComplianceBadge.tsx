/**
 * OSCAL compliance status chip (ADR-0040) for list rows, detail pages and editors. Clicking a
 * non-compliant badge opens the full list of non-compliant fields in a modal. Any other status is shown to
 * OSCAL experts only (ADR-0066).
 */
import { useState } from 'react';
import { useI18n } from '@/shared/i18n';
import { Modal } from '@/shared/Modal';
import { OSCAL_AUTHORING_VERSION } from '@/models/oscalBase';
import { useUserSettings } from '@/shared/useUserSettings';
import { isBlockingIssue, type ComplianceReport } from '@/models/compliance';
import { showsCompliance } from './showsCompliance';
import { ComplianceIssueList } from './ComplianceIssueList';

interface Props {
  report: ComplianceReport | undefined;
  /** Artifact title, for the modal heading. */
  title?: string;
}

export function ComplianceBadge({ report, title }: Props) {
  const { t } = useI18n();
  const { expert } = useUserSettings();
  const [open, setOpen] = useState(false);
  const version = OSCAL_AUTHORING_VERSION;
  const status = report?.status ?? 'checking';
  if (!showsCompliance(report, expert.showOscalDetails)) return null;
  // A compliant artifact may still carry warnings (missing creator, PO 2026-12-06): say so and let
  // the user open them.
  const warnings = status === 'compliant' ? report!.issues.length : 0;
  const label =
    status === 'checking'
      ? t('compliance_badge_checking')
      : status === 'compliant'
        ? warnings > 0
          ? t('compliance_badge_compliant_warnings', { version, count: warnings })
          : t('compliance_badge_compliant', { version })
        : status === 'unchecked'
          ? t('compliance_badge_unchecked')
          : t('compliance_badge_non_compliant', { count: report!.issues.filter(isBlockingIssue).length });
  return (
    <>
      <button
        type="button"
        className={`compliance-badge compliance-badge--${status}`}
        data-testid="compliance-badge"
        data-status={status}
        title={t('compliance_badge_title', { version })}
        disabled={status !== 'non-compliant' && warnings === 0}
        onClick={() => setOpen(true)}
      >
        {label}
      </button>
      {report && (report.status === 'non-compliant' || warnings > 0) && (
        <Modal open={open} onClose={() => setOpen(false)} title={title}>
          <p>
            <strong>
              {report.status === 'non-compliant'
                ? t('compliance_issues_heading', { count: report.issues.filter(isBlockingIssue).length, version })
                : t('compliance_warnings_heading', { count: warnings })}
            </strong>
          </p>
          <ComplianceIssueList issues={report.issues} />
          <p>
            <small>{t('compliance_panel_hint')}</small>
          </p>
        </Modal>
      )}
    </>
  );
}
