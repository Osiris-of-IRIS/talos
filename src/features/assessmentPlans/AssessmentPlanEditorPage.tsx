// Assessment Plan editor (ADR-0047 tabs): metadata, the controls table (objectives and methods; an
// edit marks the row "manual", ADR-0057 §2), tasks, terms, back-matter. Plans are created by the
// assistant. Decision IDs: ADR-0057, ADR-0068, ADR-0047, ADR-0040.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useUnsavedChanges } from '@/shared/unsavedChanges';
import { useI18n } from '@/shared/i18n';
import { ArtifactRepository } from '@/data/artifactRepository';
import type { Part } from '@/models/control';
import type { AssessmentPlan } from '@/models/assessmentPlan';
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
import { assessmentRowsOf, withRowParts, withoutRow } from '@/data/assessmentPlanGeneration';
import { AddControls } from './AddControls';
import { TasksTab } from './TasksTab';
import { TermsTab } from './TermsTab';
import { AssessmentControlsTable } from './AssessmentControlsTable';
import { ImportSspView } from './AssessmentPlanDetailPage';

export function AssessmentPlanEditorPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { uuid = '' } = useParams();
  const { record } = useArtifactRecord<AssessmentPlan>('assessmentPlan', uuid);
  const [draft, setDraft] = useState<AssessmentPlan | null>(null);
  const [saving, setSaving] = useState(false);
  const saved = useUnsavedChanges(draft);
  const index = useCatalogIndex();
  const draftCompliance = useDraftCompliance('assessmentPlan', draft);
  const rows = useMemo(() => (draft ? assessmentRowsOf(draft) : []), [draft]);

  const update = useCallback(
    (fn: (plan: AssessmentPlan) => AssessmentPlan) => setDraft((d) => (d ? fn(d) : d)),
    [],
  );
  const editRow = useCallback(
    (controlId: string, parts: Part[]) => update((p) => withRowParts(p, controlId, parts)),
    [update],
  );
  const removeRow = useCallback((controlId: string) => update((p) => withoutRow(p, controlId)), [update]);

  useEffect(() => {
    if (record) setDraft(structuredClone(record.artifact));
  }, [record]);

  if (record === undefined || (record && !draft)) return <p>{t('common_loading')}</p>;
  if (record === null || !draft) {
    return (
      <ArtifactNotFound
        listPath="/assessment-plans"
        listLabel={t('landing_feature_assessment_plans')}
        message={t('ap_not_found')}
        testId="ap-not-found"
      />
    );
  }

  async function save() {
    if (!draft || !draft.metadata.title.trim()) return;
    setSaving(true);
    try {
      const toSave = structuredClone(draft);
      await ArtifactRepository.forType<AssessmentPlan>('assessmentPlan').update(
        toSave.uuid,
        toSave,
      );
      saved();
      navigate(`/assessment-plans/${toSave.uuid}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="document-page" data-testid="ap-editor">
      <p>
        <Link to={`/assessment-plans/${draft.uuid}`}>
          ← {draft.metadata.title || t('landing_feature_assessment_plans')}
        </Link>
      </p>
      <ArtifactHeader icon="edit" title={t('ap_edit_heading')} sticky>
        <SaveAction testId="save-ap" onSave={() => void save()} disabled={saving} />
      </ArtifactHeader>
      <DraftOpenReferences record={record} draft={draft} setDraft={setDraft} />
      <ArtifactTabs
        type="assessmentPlan"
        metadata={() => <MetadataEditor artifact={draft} onChange={setDraft} />}
        backMatter={() => <BackMatterEditor artifact={draft} onChange={setDraft} />}
        backMatterCount={draft.backMatter?.resources?.length ?? 0}
        tabs={[
          {
            id: 'import-ssp',
            label: t('tab_import_ssp'),
            render: () => <ImportSspView plan={draft} />,
          },
          {
            id: 'controls',
            label: t('tab_reviewed_controls'),
            count: rows.length,
            render: () => (
              <>
                <p>
                  <small>{t('ap_editor_controls_hint')}</small>
                </p>
                <AddControls plan={draft} index={index} update={update} />
                <AssessmentControlsTable
                  rows={rows}
                  index={index}
                  onEdit={editRow}
                  onRemove={removeRow}
                />
              </>
            ),
          },
          {
            id: 'tasks',
            label: t('tab_tasks'),
            count: draft.tasks?.length ?? 0,
            render: () => <TasksTab plan={draft} update={update} />,
          },
          {
            id: 'terms',
            label: t('tab_terms'),
            count: draft.termsAndConditions?.parts?.length ?? 0,
            render: () => <TermsTab plan={draft} update={update} />,
          },
        ]}
      />
      <DraftCompliancePanel report={draftCompliance} title={draft.metadata.title} />
    </main>
  );
}
