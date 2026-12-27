// Management Dashboard (mission §C) in tabs (ADR-0115): at a glance with what waits for the management, then risks, implementation, assessments
// and other standards. Each fits a window; what is secondary is found by pointing, switches and links. Decision IDs: ADR-0115, ADR-0034, ADR-0076.
import { Link } from 'react-router-dom';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { Tabs } from '@/shared/Tabs';
import { AssessmentsTab } from './AssessmentsTab';
import { ImplementationTab } from './ImplementationTab';
import { RingTile } from './RingTile';
import { RisksTab } from './RisksTab';
import { StandardsTab } from './StandardsTab';
import { useDashboardData } from './useDashboardData';
import { useRiskOverview } from './useRiskOverview';
import { WaitingCard } from './WaitingCard';
import './dashboard.css';

export function DashboardPage() {
  const { t } = useI18n();
  const { ready, ssps, poams, catalogs, groups, index, requirementsOf, failed, coverage, assessment, months, hasResults } = useDashboardData();
  const overview = useRiskOverview({ ready, ssps, poams, index });
  const decide = overview?.waiting.find((w) => w.id === 'risks')?.count ?? 0;

  return (
    <main data-testid="dashboard-page" className="dashboard">
      <p>
        <Link to="/">← {t('app_title')}</Link>
      </p>
      <h1><Icon name="dashboard" /> {t('dashboard_heading')}</h1>
      {overview ? (
        <Tabs
          ariaLabel={t('dashboard_heading')}
          tabs={[
            {
              id: 'overview',
              label: t('home_overview'),
              render: () => (
                <div className="dash-stack">
                  <WaitingCard waiting={overview.waiting} />
                  {ssps.length > 0 ? <RingTile ssps={ssps} groups={groups} coverage={coverage} assessment={assessment} /> : <p data-testid="dashboard-empty"><Icon name="empty" /> {t('ssp_empty')}</p>}
                </div>
              ),
            },
            {
              id: 'risks',
              label: (
                <>
                  {t('landing_feature_risks')}
                  {decide > 0 && (
                    <>
                      {' '}
                      <span className="dash-badge" aria-hidden="true">{decide}</span>
                      <span className="sr-only">{t('dashboard_badge', { count: decide })}</span>
                    </>
                  )}
                </>
              ),
              render: () => <RisksTab risks={overview.risks} />,
            },
            { id: 'implementation', label: t('dashboard_tab_implementation'), render: () => <ImplementationTab coverage={coverage} ssps={ssps} catalogs={catalogs} requirementsOf={requirementsOf} failed={failed} /> },
            { id: 'assessments', label: t('dashboard_tab_assessments'), render: () => <AssessmentsTab state={assessment} months={months} hasResults={hasResults} /> },
            { id: 'standards', label: t('dashboard_tab_standards'), render: () => <StandardsTab ssps={ssps} index={index} failed={failed} /> },
          ]}
        />
      ) : (
        <p>{t('common_loading')}</p>
      )}
    </main>
  );
}
