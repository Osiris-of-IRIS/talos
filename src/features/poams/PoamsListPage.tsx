// POA&M list: open, overdue and closed items, and the run filter. POA&Ms are created from assessment results.
// Decision IDs: ADR-0077, ADR-0059, ADR-0057, ADR-0079, ADR-0101.
import { Link } from 'react-router-dom';
import { sspOfPoam } from '@/data/assessedSsp';
import type { StoredArtifact } from '@/data/db';
import { poamSummary } from '@/data/poamRows';
import { ArtifactListPage } from '@/features/shared/artifactList/ArtifactListPage';
import { useSspFilter } from '@/features/shared/assessment/useSspFilter';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import type { SystemSecurityPlan } from '@/models/ssp';
import { useI18n } from '@/shared/i18n';
import { ProgressBar } from '@/shared/ProgressBar';
import { percentOf } from '@/shared/ring/geometry';
import { Icon } from '@/shared/icon/Icon';
import { PoamSummaryLine } from './PoamSummaryLine';
import { usePoamsStore } from './store';
import { WaitingActions } from './WaitingActions';

const sspOf = (poam: PlanOfActionAndMilestones, { ssps }: { ssps: StoredArtifact<SystemSecurityPlan>[] }) => sspOfPoam(poam, ssps);

export function PoamsListPage() {
  const { t } = useI18n();
  const filter = useSspFilter(sspOf);
  const poams = usePoamsStore((s) => s.items);
  return (
    <ArtifactListPage
      useStore={usePoamsStore}
      type="planOfActionAndMilestones"
      name="poam"
      path="poams"
      heading={t('landing_feature_poams')}
      empty={t('poam_empty')}
      notice={<WaitingActions records={poams} />}
      hint={
        <>
          <small>{t('poam_list_hint')}</small> <Link to="/assessment-results"><Icon name="results" /> {t('landing_feature_assessment_results')}</Link>
        </>
      }
      filter={filter}
      runActions={() => null}
      row={({ artifact }) => {
        const summary = poamSummary(artifact);
        const percent = percentOf(summary.closed, summary.total);
        return {
          showRuns: true,
          facts: <PoamSummaryLine summary={summary} />,
          progress: percent !== null && <ProgressBar done={summary.closed} total={summary.total} text={t('list_share_closed', { percent })} />,
        };
      }}
    />
  );
}
