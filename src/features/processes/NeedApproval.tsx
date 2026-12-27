// The management approves the protection need of the processes and their order (BSI 300-1, 2.10; ADR-0114 §2). Decision IDs: ADR-0114, ADR-0110.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { riskHome } from '@/data/riskHome';
import { changedNeed, registerRisks } from '@/data/riskRegister';
import { ManagementApproval } from '@/features/risks/ManagementApproval';
import { needFinder } from '@/features/risks/riskData';
import { useWorkspaceArtifacts } from '@/features/shared/useWorkspaceArtifacts';
import { missingIn, type BusinessProcess } from '@/models/businessProcess';
import { needDigest, needSummary } from '@/models/managementApproval';
import { utcToday } from '@/models/day';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import type { SystemSecurityPlan } from '@/models/ssp';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';

/** Risks that were submitted when their process had another need (ADR-0114 §6). */
function ChangedRisks({ processes }: { processes: readonly BusinessProcess[] }) {
  const { t } = useI18n();
  const poams = useWorkspaceArtifacts<PlanOfActionAndMilestones>('planOfActionAndMilestones');
  const count = useMemo(() => {
    const needOfSubject = needFinder(processes, []);
    const today = utcToday();
    return poams.flatMap((p) => registerRisks(p.artifact, today)).filter((r) => r.subject && changedNeed(r, needOfSubject(r.subject)).length > 0).length;
  }, [poams, processes]);
  if (count === 0) return null;
  return (
    <p role="note" data-testid="process-risks-changed">
      <Icon name="warning" /> {t('process_risks_changed', { count })} <Link to="/risks?changed=1">{t('process_risks_look')}</Link>
    </p>
  );
}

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
  return (
    <>
      <ChangedRisks processes={processes} />
      <ManagementApproval home={home} content="protection-need" digest={needDigest(processes)} summary={needSummary(processes)} blocked={blocked} onChanged={() => setRefresh((n) => n + 1)} />
    </>
  );
}
