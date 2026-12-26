// SSP list + upload; a row says how far the system is, as its segment of the dashboard's ring does.
// Decision IDs: ADR-0077, ADR-0076, ADR-0109 (feature IMPL-002).
import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useSspPostures } from '@/features/dashboard/useSspPostures';
import { ArtifactListPage } from '@/features/shared/artifactList/ArtifactListPage';
import type { RowContent } from '@/features/shared/artifactList/ArtifactRow';
import { useI18n } from '@/shared/i18n';
import { ProgressBar } from '@/shared/ProgressBar';
import { percentOf } from '@/shared/ring/geometry';
import { Icon } from '@/shared/icon/Icon';
import { SaveExcelOfList } from './excel/SaveExcel';
import { useSspsStore } from './store';

export function SspListPage() {
  const { t } = useI18n();
  const postures = useSspPostures();
  const row = useCallback(
    ({ uuid }: { uuid: string }): RowContent => {
      const p = postures?.get(uuid);
      if (!p) return {};
      const percent = percentOf(p.implemented, p.total);
      return {
        progress: (
          <ProgressBar
            done={p.implemented}
            partly={p.partly}
            total={p.total}
            text={percent === null ? t('ring_no_controls') : t('list_share_implemented', { percent })}
          />
        ),
        facts: (
          <>
            {p.open > 0 && (
              <small>
                {t('poam_summary_open', { count: p.open })}
                {p.overdue > 0 && (
                  <>
                    {' '}
                    · <span className="list-alarm"><Icon name="overdue" /> {t('poam_summary_overdue', { count: p.overdue })}</span>
                  </>
                )}
              </small>
            )}
            {p.unplanned > 0 && <small className="list-alarm">✗ {t('ring_unplanned')}</small>}
          </>
        ),
      };
    },
    [postures, t],
  );
  return (
    <ArtifactListPage
      useStore={useSspsStore}
      type="systemSecurityPlan"
      name="ssp"
      path="ssps"
      heading={t('landing_feature_ssps')}
      empty={t('ssp_empty')}
      actions={
        <>
          <Link to="/ssps/new" data-testid="ssp-new">
            <Icon name="add" /> {t('ssp_new')}
          </Link>{' '}
          <Link to="/ssps/excel" data-testid="ssp-excel-load">
            <Icon name="upload" /> {t('excel_load')}
          </Link>
        </>
      }
      bulkActions={(uuids) => <SaveExcelOfList uuids={uuids} />}
      row={row}
    />
  );
}
