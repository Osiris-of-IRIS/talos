// Management Dashboard (ADR-0034, mission §C): the ring with the state at a glance (ADR-0076), then the detail: Risk Coverage,
// Control Coverage, Assessment State (ADR-0060) and compliance with other standards (ADR-0073).
import { Link } from 'react-router-dom';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { AssessmentStateTile } from './AssessmentStateTile';
import { ControlCoverageTile } from './ControlCoverageTile';
import { RingTile } from './RingTile';
import { RiskCoverageTile } from './RiskCoverageTile';
import { StandardsTile } from './StandardsTile';
import { useDashboardData } from './useDashboardData';

export function DashboardPage() {
  const { t } = useI18n();
  const { ready, ssps, catalogs, groups, index, requirementsOf, failed, coverage, assessment, months, hasResults } = useDashboardData();

  return (
    <main data-testid="dashboard-page">
      <p>
        <Link to="/">← {t('app_title')}</Link>
      </p>
      <h1><Icon name="dashboard" /> {t('dashboard_heading')}</h1>
      <p>{t('dashboard_intro')}</p>
      {ready ? (
        <>
          {ssps.length > 0 && <RingTile ssps={ssps} groups={groups} coverage={coverage} assessment={assessment} />}
          <RiskCoverageTile ssps={ssps} catalogs={catalogs} requirementsOf={requirementsOf} failed={failed} />
          <ControlCoverageTile coverage={coverage} />
          <AssessmentStateTile state={assessment} months={months} hasResults={hasResults} />
          <StandardsTile ssps={ssps} index={index} failed={failed} />
        </>
      ) : (
        <p>{t('common_loading')}</p>
      )}
    </main>
  );
}
