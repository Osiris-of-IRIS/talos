// Tab "Standards": one bar per mapping over all SSPs, all levels as a table, details on the mapping's Coverage tab.
// Decision IDs: ADR-0073 §4, ADR-0034, ADR-0079, ADR-0115.
import { useEffect, useMemo, useState } from 'react';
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
import { percentOf } from '@/shared/ring/geometry';
import { shareText } from '@/shared/ring/state';
import { BarRows, Card, TableButton } from './parts';

interface Props {
  ssps: StoredArtifact<SystemSecurityPlan>[];
  index: CatalogIndex | null;
  failed: FailedControls;
}

export function StandardsTab({ ssps, index, failed }: Props) {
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

  const [table, setTable] = useState(false);
  if (mappings.length === 0)
    return (
      <p data-testid="dashboard-standards-empty">
        <Icon name="empty" /> {t('mapping_empty')} <Link to="/mappings"><Icon name="mapping" /> {t('landing_feature_mappings')}</Link>
      </p>
    );
  return (
    <Card title={t('dashboard_standards_heading')} testId="dashboard-standards" info={<p>{t('coverage_intro')}</p>} actions={<TableButton name="dashboard-standards-by-level" open={table} onToggle={() => setTable(!table)} />}>
      {table ? (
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
      ) : (
        <BarRows
          testId="dashboard-standards-bars"
          longNames
          rows={rows.map(({ uuid, name = '', mapped, counts }) => {
            const total = mapped - counts['not-applicable'];
            const partly = counts.broader + counts.partial;
            return {
              key: uuid,
              name,
              to: `/mappings/${uuid}?tab=coverage`,
              parts: [
                { look: 'done', label: t(levelKey('full')), value: counts.full },
                { look: 'partly', label: t(levelKey('partial')), value: partly },
                { look: 'rest', label: t('dashboard_part_open'), value: total - counts.full - partly },
              ],
              value: shareText(percentOf(counts.full, total)),
            };
          })}
        />
      )}
    </Card>
  );
}
