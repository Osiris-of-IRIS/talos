// Risk management in one place (ADR-0114): the register, where an analysis is missing, and the method. Decision IDs: ADR-0114, ADR-0047.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { errorMessage } from '@/shared/messages';
import { Tabs } from '@/shared/Tabs';
import { MethodTab } from './MethodTab';
import { MissingTab } from './MissingTab';
import { RegisterTab } from './RegisterTab';
import { loadRiskWorkspace, type RiskWorkspace } from './riskData';

export function RiskRegisterPage() {
  const { t } = useI18n();
  const [data, setData] = useState<RiskWorkspace | null>(null);
  const [failed, setFailed] = useState<unknown>(null);
  const load = useCallback(() => {
    let active = true;
    loadRiskWorkspace().then((loaded) => active && setData(loaded), (e: unknown) => active && setFailed(e));
    return () => {
      active = false;
    };
  }, []);
  useEffect(load, [load]);
  const reload = () => void load();
  return (
    <main data-testid="risk-register-page">
      <p>
        <Link to="/">← {t('app_title')}</Link>
      </p>
      <h1>
        <Icon name="risk" /> {t('register_heading')}
      </h1>
      <p>{t('register_intro')}</p>
      {failed !== null && <p role="alert">{errorMessage(t, failed)}</p>}
      {data ? (
        <>
          {!data.method && (
            <p role="note" data-testid="register-no-method">
              <Icon name="tip" /> {t('register_no_method')} <Link to="/risks?tab=method">{t('risk_method_heading')}</Link>
            </p>
          )}
          <Tabs
            ariaLabel={t('register_heading')}
            tabs={[
              { id: 'register', label: t('register_tab'), count: data.rows.filter((r) => r.step !== 'closed').length, render: () => <RegisterTab rows={data.rows} method={data.method} /> },
              { id: 'missing', label: t('missing_tab'), count: data.missing.processes.filter((p) => p.risks === 0).length + data.missing.assets.length, render: () => <MissingTab data={data} onChanged={reload} /> },
              { id: 'method', label: t('risk_method_heading'), render: () => <MethodTab data={data} onChanged={reload} /> },
            ]}
          />
        </>
      ) : (
        failed === null && <p>{t('common_loading')}</p>
      )}
    </main>
  );
}
