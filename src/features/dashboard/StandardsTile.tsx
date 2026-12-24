// Dashboard section "Compliance with other standards": one line per mapping over all SSPs, details on the mapping's
// Coverage tab. Decision IDs: ADR-0073 §4, ADR-0034, ADR-0079.
import { useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import type { FailedControls } from '@/data/assessedSsp';
import type { CatalogIndex } from '@/data/catalogResolution';
import type { StoredArtifact } from '@/data/db';
import { mappingNames } from '@/data/mappingRelations';
import { levelKey } from '@/features/mappings/coverageLabels';
import { computeCoverage, controlStatuses, COVERAGE_LEVELS } from '@/features/mappings/mappingCoverage';
import { StackCell, StackRow, StackableTable } from '@/features/shared/StackableTable';
import { useMappingsStore } from '@/features/mappings/store';
import type { SystemSecurityPlan } from '@/models/ssp';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';

interface Props {
  ssps: StoredArtifact<SystemSecurityPlan>[];
  index: CatalogIndex | null;
  failed: FailedControls;
}

export function StandardsTile({ ssps, index, failed }: Props) {
  const { t } = useI18n();
  const { items: mappings, load } = useMappingsStore();
  useEffect(() => {
    void load();
  }, [load]);
  const rows = useMemo(() => {
    if (!index || mappings.length === 0) return [];
    const statuses = controlStatuses(ssps, index, failed);
    const names = mappingNames(mappings);
    return mappings.map(({ uuid, artifact }) => ({
      uuid,
      name: names.get(uuid),
      ...computeCoverage(artifact, index, statuses),
    }));
  }, [ssps, index, mappings, failed]);

  return (
    <section>
      <h2>{t('dashboard_standards_heading')}</h2>
      <p>{t('coverage_intro')}</p>
      {mappings.length === 0 && (
        <p data-testid="dashboard-standards-empty">
          <Icon name="empty" /> {t('mapping_empty')} <Link to="/mappings"><Icon name="mapping" /> {t('landing_feature_mappings')}</Link>
        </p>
      )}
      {rows.length > 0 && (
        <StackableTable
          compact="named"
          testId="dashboard-standards-table"
          columns={[t('landing_feature_mappings'), t('coverage_mapped'), ...COVERAGE_LEVELS.map((l) => t(levelKey(l)))]}
        >
          {rows.map((r) => (
            <StackRow key={r.uuid} data-testid={`dashboard-standards-row-${r.uuid}`}>
              <StackCell label={t('landing_feature_mappings')}>
                <Link to={`/mappings/${r.uuid}?tab=coverage`}>{r.name}</Link>
              </StackCell>
              <StackCell label={t('coverage_mapped')}>{r.mapped}</StackCell>
              {COVERAGE_LEVELS.map((l) => (
                <StackCell key={l} label={t(levelKey(l))}>{r.counts[l]}</StackCell>
              ))}
            </StackRow>
          ))}
        </StackableTable>
      )}
    </section>
  );
}
