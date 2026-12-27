// The management approves the protection need of the processes and their order (BSI 300-1, 2.10; ADR-0114 §2). Decision IDs: ADR-0114, ADR-0110.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { riskHome } from '@/data/riskHome';
import { ManagementApproval } from '@/features/risks/ManagementApproval';
import { useWorkspaceArtifacts } from '@/features/shared/useWorkspaceArtifacts';
import { missingIn, type BusinessProcess } from '@/models/businessProcess';
import { needDigest, needSummary } from '@/models/managementApproval';
import type { SystemSecurityPlan } from '@/models/ssp';
import { useI18n } from '@/shared/i18n';

export function NeedApproval({ processes }: { processes: readonly BusinessProcess[] }) {
  const { t } = useI18n();
  const [refresh, setRefresh] = useState(0);
  const ssps = useWorkspaceArtifacts<SystemSecurityPlan>('systemSecurityPlan', refresh);
  const home = riskHome(ssps);
  // Not read yet, or none: there is no place to write it, and nothing to choose.
  if (ssps.length === 0) return null;
  if (!home)
    return (
      <p data-testid="need-approval-no-home">
        {t('approval_need_no_home')} <Link to="/risks?tab=method">{t('risk_method_heading')}</Link>
      </p>
    );
  const blocked = processes.some((p) => missingIn(p).includes('need')) ? t('approval_need_blocked') : undefined;
  return <ManagementApproval home={home} content="protection-need" digest={needDigest(processes)} summary={needSummary(processes)} blocked={blocked} onChanged={() => setRefresh((n) => n + 1)} />;
}
