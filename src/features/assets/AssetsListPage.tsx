// The Assets page — the SSP-bootstrap assistant's input data: the list, and loading and saving it. Decision IDs: ADR-0026, ADR-0042, ADR-0063, ADR-0081, ADR-0106.
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { MissingLibraryCatalogs } from '@/features/shared/references/MissingLibraryCatalogs';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { errorMessage, messageText } from '@/shared/messages';
import { Tabs } from '@/shared/Tabs';
import { useToast } from '@/shared/toast';
import { AssetsTab } from './AssetsTab';
import { EnvironmentStatus } from './EnvironmentStatus';
import { useEnvironmentStore } from './environmentStore';
import { isFiltered, withoutFilter } from './filterParams';
import { LoadTab } from './LoadTab';
import { useAssetsStore } from './store';

export function AssetsListPage() {
  const { t } = useI18n();
  const { showToast } = useToast();
  const { assets, error, warnings, load } = useAssetsStore();
  const { phase, loads } = useEnvironmentStore();
  const tRef = useRef(t); // a new language does not say old messages again
  tRef.current = t;
  // Before the store was read nobody knows which tab comes first.
  const [read, setRead] = useState(false);

  useEffect(() => {
    void load().finally(() => setRead(true));
  }, [load]);

  // A filter would hide the next list.
  const [params, setParams] = useSearchParams();
  const stale = read && assets.length === 0 && isFiltered(params);
  useEffect(() => {
    if (stale) setParams((before) => withoutFilter(before), { replace: true });
  }, [stale, setParams]);

  // Reacts to the store's own error/warnings state (not just this page's own upload calls)
  // so a warning/error set by any caller — including a test driving the store directly — still
  // surfaces. Both fields are freshly-created values whenever the store sets them (a new array,
  // or reset to null/[] first), so this never misses a repeated identical result.
  useEffect(() => {
    if (error) showToast(errorMessage(tRef.current, error), 'error');
  }, [error, showToast]);

  useEffect(() => {
    if (warnings.length > 0) showToast(warnings.map((w) => messageText(tRef.current, w)).join(' '), 'warning');
  }, [warnings, showToast]);

  return (
    <main data-testid="assets-page">
      <p>
        <Link to="/">← {t('app_title')}</Link>
      </p>
      <h1><Icon name="assets" /> {t('assets_page_heading')}</h1>
      <EnvironmentStatus />
      {/* While they are loaded anyway, there is nothing to import. */}
      {phase === 'idle' && <MissingLibraryCatalogs refreshKey={loads} />}
      {read || assets.length > 0 ? (
        <Tabs
          ariaLabel={t('assets_page_heading')}
          defaultTabId={assets.length > 0 ? 'list' : 'load'}
          tabs={[
            { id: 'list', label: t('assets_tab_list'), count: assets.length, render: () => <AssetsTab /> },
            { id: 'load', label: t('assets_tab_load'), render: () => <LoadTab /> },
          ]}
        />
      ) : (
        <p>{t('common_loading')}</p>
      )}
    </main>
  );
}
