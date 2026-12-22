// Localized list of non-compliant fields (ADR-0040): "<path>: <reason>", JSON pointer as a tooltip.
// Warnings (missing creator, PO 2026-12-06) carry data-severity="warning"; their reason says so.
import { useEffect, useState } from 'react';
import { controlIdAsName, loadControlNames, type ControlNamer } from '@/data/controlNames';
import { useI18n } from '@/shared/i18n';
import { formatIssuePath, formatIssueReason } from '@/shared/complianceMessages';
import type { ComplianceIssue } from '@/models/compliance';

interface Props {
  issues: readonly ComplianceIssue[];
  /** Show at most this many, then "…and N more" (default: all). */
  limit?: number;
}

export function ComplianceIssueList({ issues, limit }: Props) {
  const { t } = useI18n();
  // Requirements are named by their control's label, which only the catalogs know (ADR-0016).
  const [nameOf, setNameOf] = useState<ControlNamer>(() => controlIdAsName);
  useEffect(() => {
    let active = true;
    void loadControlNames(issues).then((next) => {
      if (active) setNameOf(() => next);
    });
    return () => {
      active = false;
    };
  }, [issues]);
  const shown = limit !== undefined ? issues.slice(0, limit) : issues;
  return (
    <>
      <ul className="compliance-issue-list" data-testid="compliance-issue-list">
        {shown.map((issue) => (
          <li
            key={`${issue.pointer} ${issue.code}`}
            data-testid="compliance-issue"
            data-severity={issue.severity ?? 'error'}
            className={issue.severity === 'warning' ? 'compliance-issue--warning' : undefined}
            title={issue.pointer}
          >
            <strong>{formatIssuePath(t, issue, nameOf)}</strong>: {formatIssueReason(t, issue)}
          </li>
        ))}
      </ul>
      {shown.length < issues.length && (
        <p>
          <small data-testid="compliance-issues-more">
            {t('compliance_issues_more', { count: issues.length - shown.length })}
          </small>
        </p>
      )}
    </>
  );
}
