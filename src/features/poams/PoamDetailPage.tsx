// POA&M read page (ADR-0047 tabs): its SSP and source results, the items in order.
// Decision IDs: ADR-0059, ADR-0047.
import { useMemo } from 'react';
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
import {
  candidateFromRecord,
  resolveReference,
  resolvedWorkspaceValue,
} from '@/data/referenceResolution';
import { poamResults, poamRowsOf, poamSummary } from '@/data/poamGeneration';
import { PoamTable } from './PoamTable';
import { PoamSummaryLine } from './PoamSummaryLine';
import { usePoamFacts } from './usePoamFacts';

export function PoamSourceView({ poam }: { poam: PlanOfActionAndMilestones }) {
  const { t } = useI18n();
  const ssps = useWorkspaceSsps();
  const results = useWorkspaceArtifacts<AssessmentResults>('assessmentResults');
  const ssp = poam.importSsp
    ? resolvedWorkspaceValue(
        resolveReference(
          { href: poam.importSsp.href, backMatter: poam.backMatter },
          {
            targetTypes: ['systemSecurityPlan'],
            candidates: ssps.map((s) => candidateFromRecord(s)),
            library: [],
          },
        ),
      )
    : undefined;
  const source = poamResults(poam, results);
  return (
    <div data-testid="poam-source">
      <p>
        {t('poam_ssp_label')}{' '}
        {ssp ? (
          <Link to={`/ssps/${ssp.uuid}`}>🖥️ {ssp.artifact.metadata.title}</Link>
        ) : (
          <span>{t('poam_ssp_none')}</span>
        )}
      </p>
      <p>
        {t('poam_results_label')}{' '}
        {source ? (
          <Link to={`/assessment-results/${source.uuid}`}>✅ {source.artifact.metadata.title}</Link>
        ) : (
          <span>{t('poam_results_none')}</span>
        )}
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
  const { factsOf } = usePoamFacts();
  const rows = useMemo(
    () => (record ? poamRowsOf(record.artifact, factsOf) : []),
    [record, factsOf],
  );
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
  return (
    <ArtifactPage
      type="planOfActionAndMilestones"
      record={record}
      onUpdated={reload}
      testId="poam-detail"
      symbol="🛠️"
      listPath="/poams"
      listLabel={t('landing_feature_poams')}
      editPath={`/poams/${record.uuid}/edit`}
      editTestId="poam-edit"
      banner={<PoamSummaryLine summary={poamSummary(record.artifact)} />}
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
              <PoamTable rows={rows} index={index} />
            ) : (
              <EmptyTab>{t('poam_no_items')}</EmptyTab>
            ),
        },
      ]}
    />
  );
}
