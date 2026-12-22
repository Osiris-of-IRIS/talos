// POA&M list: open, overdue and closed items, and the run filter. POA&Ms are created from assessment results.
// Decision IDs: ADR-0077, ADR-0059, ADR-0057.
import { Link } from 'react-router-dom';
import { poamSummary } from '@/data/poamGeneration';
import { ArtifactListPage } from '@/features/shared/artifactList/ArtifactListPage';
import { useI18n } from '@/shared/i18n';
import { ProgressBar } from '@/shared/ProgressBar';
import { percentOf } from '@/shared/ring/geometry';
import { PoamSummaryLine } from './PoamSummaryLine';
import { usePoamsStore } from './store';

export function PoamsListPage() {
  const { t } = useI18n();
  return (
    <ArtifactListPage
      useStore={usePoamsStore}
      type="planOfActionAndMilestones"
      name="poam"
      path="poams"
      heading={`🛠️ ${t('landing_feature_poams')}`}
      empty={t('poam_empty')}
      hint={
        <>
          <small>{t('poam_list_hint')}</small> <Link to="/assessment-results">✅ {t('landing_feature_assessment_results')}</Link>
        </>
      }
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
