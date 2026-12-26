// Business processes, the impact of information types, and what follows for the assets (ADR-0110). Decision IDs: ADR-0110, ADR-0106.
import { Link } from 'react-router-dom';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { Tabs } from '@/shared/Tabs';
import { InformationTab } from './InformationTab';
import { ListTab } from './ListTab';
import { PassOnTab } from './PassOnTab';
import { useProcesses } from './useProcesses';
import './processes.css';

export function ProcessesPage() {
  const { t } = useI18n();
  const { data, assets } = useProcesses();
  return (
    <main data-testid="processes-page">
      <p>
        <Link to="/">← {t('app_title')}</Link>
      </p>
      <h1>
        <Icon name="process" /> {t('processes_heading')}
      </h1>
      <p>{t('processes_intro')}</p>
      {data ? (
        <Tabs
          ariaLabel={t('processes_heading')}
          tabs={[
            { id: 'list', label: t('processes_tab_list'), count: data.processes.length, render: () => <ListTab processes={data.processes} assets={assets} /> },
            { id: 'information', label: t('common_information_types'), render: () => <InformationTab data={data} assets={assets} /> },
            { id: 'assets', label: t('processes_tab_assets'), render: () => <PassOnTab data={data} assets={assets} /> },
          ]}
        />
      ) : (
        <p>{t('common_loading')}</p>
      )}
    </main>
  );
}
