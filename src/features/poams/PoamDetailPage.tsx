// POA&M read page (ADR-0047 tabs): its SSP and source results, the items in order.
// Decision IDs: ADR-0059, ADR-0047, ADR-0101, ADR-0103.
import { Fragment, useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useI18n } from '@/shared/i18n';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import type { AssessmentResults } from '@/models/assessmentResults';
import { ArtifactPage, ArtifactNotFound } from '@/features/shared/artifactPage/ArtifactPage';
import { EmptyTab } from '@/features/shared/artifactPage/ArtifactTabs';
import { useArtifactRecord } from '@/features/shared/artifactPage/useArtifactRecord';
import { useWorkspaceArtifacts } from '@/features/shared/useWorkspaceArtifacts';
import { useWorkspaceSsps } from '@/features/shared/useWorkspaceSsps';
import { useCatalogIndex } from '@/features/shared/useCatalogIndex';
import { sspOfPoam } from '@/data/assessedSsp';
import { poamResults } from '@/data/poamGeneration';
import { poamRowsOf, poamSummary } from '@/data/poamRows';
import { Icon } from '@/shared/icon/Icon';
import { PoamTable } from './PoamTable';
import { PoamSummaryLine } from './PoamSummaryLine';
import { RiskNotice } from './RiskNotice';
import { useRiskCases } from './useRiskCases';
import { usePoamFacts } from './usePoamFacts';

export function PoamSourceView({ poam }: { poam: PlanOfActionAndMilestones }) {
  const { t } = useI18n();
  const ssps = useWorkspaceSsps();
  const results = useWorkspaceArtifacts<AssessmentResults>('assessmentResults');
  const ssp = sspOfPoam(poam, ssps);
  const sources = poamResults(poam, results);
  return (
    <div data-testid="poam-source">
      <p>
        {t('poam_ssp_label')}{' '}
        {ssp ? (
          <Link to={`/ssps/${ssp.uuid}`}><Icon name="ssp" /> {ssp.artifact.metadata.title}</Link>
        ) : (
          <span>{t('poam_ssp_none')}</span>
        )}
      </p>
      <p>
        {t('poam_results_label')}{' '}
        {sources.length === 0 && <span>{t('poam_results_none')}</span>}
        {sources.map((source, i) => (
          <Fragment key={source.uuid}>
            {i > 0 && ', '}
            <Link to={`/assessment-results/${source.uuid}`}><Icon name="results" /> {source.artifact.metadata.title}</Link>
          </Fragment>
        ))}
      </p>
    </div>
  );
}

export function PoamDetailPage() {
  const { t } = useI18n();
  const { uuid = '' } = useParams();
  const { record, reload } = useArtifactRecord<PlanOfActionAndMilestones>(
    'planOfActionAndMilestones',
    uuid,
  );
  const index = useCatalogIndex();
  const ssps = useWorkspaceSsps();
  const { factsOf } = usePoamFacts();
  const rows = useMemo(
    () => (record ? poamRowsOf(record.artifact, factsOf) : []),
    [record, factsOf],
  );
  const risks = useRiskCases(record?.artifact, index, ssps);
  if (record === undefined) return <p>{t('common_loading')}</p>;
  if (record === null) {
    return (
      <ArtifactNotFound
        listPath="/poams"
        listLabel={t('landing_feature_poams')}
        message={t('poam_not_found')}
        testId="poam-not-found"
      />
    );
  }
  const ssp = sspOfPoam(record.artifact, ssps);
  const risksPath = `/poams/${record.uuid}/risks`;
  return (
    <ArtifactPage
      type="planOfActionAndMilestones"
      record={record}
      onUpdated={reload}
      testId="poam-detail"
      listPath="/poams"
      listLabel={t('landing_feature_poams')}
      editPath={`/poams/${record.uuid}/edit`}
      editTestId="poam-edit"
      actions={
        <>
          {ssp && (
            <Link to={`/ssps/${ssp.uuid}/actions`} data-testid="poam-update-actions">
              <Icon name="poam" /> {t('actions_heading')}
            </Link>
          )}{' '}
          {risks.size > 0 && (
            <Link to={risksPath} data-testid="poam-risks">
              <Icon name="overdue" /> {t('risks_heading')}
            </Link>
          )}
        </>
      }
      banner={
        <>
          <PoamSummaryLine summary={poamSummary(record.artifact)} />
          <RiskNotice poam={record.uuid} cases={[...risks.values()]} />
        </>
      }
      tabs={[
        {
          id: 'source',
          label: t('tab_poam_source'),
          render: () => <PoamSourceView key={record.updatedAt} poam={record.artifact} />,
        },
        {
          id: 'items',
          label: t('tab_poam_items'),
          count: rows.length,
          render: () =>
            rows.length > 0 ? (
              <PoamTable metadata={record.artifact.metadata} rows={rows} index={index} risks={risks} risksPath={risksPath} />
            ) : (
              <EmptyTab>{t('poam_no_items')}</EmptyTab>
            ),
        },
      ]}
    />
  );
}
