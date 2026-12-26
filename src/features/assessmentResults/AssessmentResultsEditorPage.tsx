// Assessment Results editor (ADR-0047 tabs): metadata, the period, the results table (outcome,
// evidence, link, date per control), back-matter. Decision IDs: ADR-0058, ADR-0047, ADR-0040.
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useUnsavedChanges } from '@/shared/unsavedChanges';
import { useI18n } from '@/shared/i18n';
import { ArtifactRepository } from '@/data/artifactRepository';
import type { AssessmentResults } from '@/models/assessmentResults';
import { MetadataEditor } from '@/features/shared/MetadataEditor';
import { BackMatterEditor } from '@/features/shared/BackMatterEditor';
import { DraftOpenReferences } from '@/features/shared/references/DraftOpenReferences';
import { ArtifactHeader, SaveAction } from '@/features/shared/artifactPage/ArtifactHeader';
import { ArtifactTabs } from '@/features/shared/artifactPage/ArtifactTabs';
import { ArtifactNotFound } from '@/features/shared/artifactPage/ArtifactPage';
import { useArtifactRecord } from '@/features/shared/artifactPage/useArtifactRecord';
import { useDraftCompliance } from '@/features/shared/compliance/useCompliance';
import { DraftCompliancePanel } from '@/features/shared/compliance/DraftCompliancePanel';
import { useCatalogIndex } from '@/features/shared/useCatalogIndex';
import { resultRowsOf, resultSummary, withResultRow } from '@/data/assessmentResultsGeneration';
import { changePlace } from '@/data/responsiblePlaces';
import { ASSESSOR } from '@/models/roles';
import { ResponsibleField } from '@/features/shared/responsible/ResponsibleField';
import { useToast } from '@/shared/toast';
import { isFutureDay } from '@/models/day';
import { Field } from '@/shared/form/Field';
import { AssessorConflicts } from './AssessorConflicts';
import { ResultsTable } from './ResultsTable';
import { ResultSummaryLine } from './ResultSummaryLine';
import { ImportApView } from './AssessmentResultsDetailPage';

const toInstant = (date: string) => (date ? `${date}T00:00:00Z` : undefined);

export function AssessmentResultsEditorPage() {
  const { t } = useI18n();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const { uuid = '' } = useParams();
  const { record } = useArtifactRecord<AssessmentResults>('assessmentResults', uuid);
  const [draft, setDraft] = useState<AssessmentResults | null>(null);
  const [saving, setSaving] = useState(false);
  const saved = useUnsavedChanges(draft);
  const index = useCatalogIndex();
  const draftCompliance = useDraftCompliance('assessmentResults', draft);
  const rows = useMemo(() => (draft ? resultRowsOf(draft) : []), [draft]);

  useEffect(() => {
    if (record) setDraft(structuredClone(record.artifact));
  }, [record]);

  if (record === undefined || (record && !draft)) return <p>{t('common_loading')}</p>;
  if (record === null || !draft) {
    return (
      <ArtifactNotFound
        listPath="/assessment-results"
        listLabel={t('landing_feature_assessment_results')}
        message={t('ar_not_found')}
        testId="ar-not-found"
      />
    );
  }
  const result = draft.results[0];

  function setPeriod(field: 'start' | 'end', date: string) {
    setDraft((d) => {
      if (!d) return d;
      const next = structuredClone(d);
      const r = next.results[0]!;
      const instant = toInstant(date);
      if (field === 'start') r.start = instant ?? r.start;
      else if (instant) r.end = instant;
      else delete r.end;
      return next;
    });
  }

  async function save() {
    if (!draft || !draft.metadata.title.trim()) return;
    const future = rows.filter((r) => isFutureDay(r.date)).length;
    if (future > 0) {
      showToast(t('ar_date_future_count', { count: future }), 'error');
      return;
    }
    setSaving(true);
    try {
      const toSave = structuredClone(draft);
      await ArtifactRepository.forType<AssessmentResults>('assessmentResults').update(
        toSave.uuid,
        toSave,
      );
      saved();
      navigate(`/assessment-results/${toSave.uuid}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="document-page" data-testid="ar-editor">
      <p>
        <Link to={`/assessment-results/${draft.uuid}`}>
          ← {draft.metadata.title || t('landing_feature_assessment_results')}
        </Link>
      </p>
      <ArtifactHeader icon="edit" title={t('ar_edit_heading')} sticky>
        <SaveAction testId="save-ar" onSave={() => void save()} disabled={saving} />
      </ArtifactHeader>
      <DraftOpenReferences record={record} draft={draft} setDraft={setDraft} />
      <AssessorConflicts results={draft} index={index} />
      <ArtifactTabs
        type="assessmentResults"
        metadata={() => <MetadataEditor artifact={draft} onChange={setDraft} />}
        backMatter={() => <BackMatterEditor artifact={draft} onChange={setDraft} />}
        backMatterCount={draft.backMatter?.resources?.length ?? 0}
        tabs={[
          {
            id: 'plan',
            label: t('tab_assessment_plan'),
            render: () => (
              <>
                <ImportApView results={draft} />
                <Field label={t('ar_assessors')} composite wide hint={t('ar_assessors_hint')}>
                  <ResponsibleField
                    testId="ar-assessors"
                    form="parties"
                    place="assessment"
                    metadata={draft.metadata}
                    value={draft.metadata.responsibleParties?.filter((r) => r.roleId === ASSESSOR)}
                    onChange={(change) => setDraft((d) => (d ? changePlace('assessmentResults', d, { kind: 'assessment' }, change) : d))}
                  />
                </Field>
                {result && (
                  <div className="fields">
                    <Field label={t('ar_start_label')}>
                      <input
                        type="date"
                        value={result.start.slice(0, 10)}
                        onChange={(e) => setPeriod('start', e.target.value)}
                        data-testid="ar-start"
                      />
                    </Field>
                    <Field label={t('ar_end_label')}>
                      <input
                        type="date"
                        value={result.end?.slice(0, 10) ?? ''}
                        onChange={(e) => setPeriod('end', e.target.value)}
                        data-testid="ar-end"
                      />
                    </Field>
                  </div>
                )}
              </>
            ),
          },
          {
            id: 'results',
            label: t('tab_results'),
            count: rows.length,
            render: () => (
              <>
                <p>
                  <ResultSummaryLine summary={resultSummary(draft)} />{' '}
                  <small>{t('ar_editor_hint')}</small>
                </p>
                <ResultsTable
                  rows={rows}
                  index={index}
                  onRecord={(controlId, rec) =>
                    setDraft((d) => (d ? withResultRow(d, controlId, rec) : d))
                  }
                />
              </>
            ),
          },
        ]}
      />
      <DraftCompliancePanel report={draftCompliance} title={draft.metadata.title} />
    </main>
  );
}
