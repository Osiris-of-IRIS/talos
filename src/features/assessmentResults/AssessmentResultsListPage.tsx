// Assessment Results list: upload, run filter and run zip, outcome counts, bulk actions. Results are
// created from a plan (its page, or a whole run on the plans list). Decision IDs: ADR-0058, ADR-0057, ADR-0027.
import { useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useCreatePoams } from '@/features/poams/useCreatePoams';
import { ArtifactRepository } from '@/data/artifactRepository';
import { poamResults } from '@/data/poamGeneration';
import { withKeyword } from '@/data/assessmentTags';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import { useAssessmentResultsStore } from './store';
import { useI18n } from '@/shared/i18n';
import { useToast } from '@/shared/toast';
import { formatImportWarnings } from '@/shared/importMessages';
import { useBulkExportDownload } from '@/features/shared/compliance/useExportDownload';
import { useRecordsCompliance } from '@/features/shared/compliance/useCompliance';
import { useArtifactUpload } from '@/features/shared/identity/useArtifactUpload';
import { IdentityBadge } from '@/features/shared/identity/IdentityBadge';
import { useIdentityGroups } from '@/features/shared/identity/useIdentityGroups';
import { ComplianceBadge } from '@/features/shared/compliance/ComplianceBadge';
import { BulkActionsBar } from '@/features/shared/BulkActionsBar';
import { useRunFilter } from '@/features/shared/assessment/useRunFilter';
import { keywordsOf } from '@/data/assessmentTags';
import { resultSummary } from '@/data/assessmentResultsGeneration';
import { ResultSummaryLine } from './ResultSummaryLine';

export function AssessmentResultsListPage() {
  const { t } = useI18n();
  const tRef = useRef(t);
  tRef.current = t;
  const { showToast } = useToast();
  const {
    items,
    loading,
    error,
    warnings,
    selected,
    load,
    importFromText,
    remove,
    toggleSelected,
    selectAll,
    removeMany,
  } = useAssessmentResultsStore();
  const fileInput = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const { create, creating } = useCreatePoams();
  // "Create POA&Ms for this run" (ADR-0059 §1): one per results document of the run that has none yet.
  async function createRunPoams(keyword: string) {
    const run = withKeyword(items, keyword);
    const existing = await ArtifactRepository.forType<PlanOfActionAndMilestones>(
      'planOfActionAndMilestones',
    ).getAll();
    const done = new Set(existing.map((p) => poamResults(p.artifact, run)?.uuid));
    const todo = run.filter((r) => !done.has(r.uuid));
    const { created } = await create(todo, run.length - todo.length);
    if (created.length > 0) navigate('/poams');
  }
  const { visible, bar } = useRunFilter(items, 'ar', (keyword) => (
    <button
      type="button"
      disabled={creating}
      onClick={() => void createRunPoams(keyword)}
      data-testid="ar-run-create-poams"
    >
      🛠️ {t('poam_run_create')}
    </button>
  ));
  const complianceByUuid = useRecordsCompliance(items);
  const { requestBulkDownload, dialog: bulkExportDialog } = useBulkExportDownload();
  const { onFileChange, dialog: identityDialog } = useArtifactUpload(
    'assessmentResults',
    importFromText,
  );
  const identityGroups = useIdentityGroups(items);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    if (error) showToast(error, 'error');
  }, [error, showToast]);
  useEffect(() => {
    if (warnings.length > 0) showToast(formatImportWarnings(tRef.current, warnings), 'warning');
  }, [warnings, showToast]);

  async function onDeleteSelected() {
    if (!globalThis.confirm(t('bulk_delete_confirm', { count: String(selected.size) }))) return;
    await removeMany([...selected]);
  }
  const allSelected = visible.length > 0 && visible.every((r) => selected.has(r.uuid));

  return (
    <main data-testid="ar-list">
      <p>
        <Link to="/">← {t('app_title')}</Link>
      </p>
      <h1>✅ {t('landing_feature_assessment_results')}</h1>
      <p>
        <small>{t('ar_list_hint')}</small>{' '}
        <Link to="/assessment-plans">📋 {t('landing_feature_assessment_plans')}</Link>
      </p>
      <div>
        <button type="button" onClick={() => fileInput.current?.click()}>
          ⭱ {t('common_upload_oscal')}
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          onChange={onFileChange}
          data-testid="ar-upload-input"
          hidden
        />
      </div>
      {bar}
      {loading && <p>{t('common_loading')}</p>}
      {!loading && items.length === 0 && <p data-testid="ar-empty">📂 {t('ar_empty')}</p>}
      {visible.length > 0 && (
        <p>
          <label>
            <input
              type="checkbox"
              checked={allSelected}
              onChange={() => selectAll(visible.map((r) => r.uuid))}
              data-testid="ar-select-all"
            />{' '}
            {t('bulk_select_all')}
          </label>
        </p>
      )}
      <BulkActionsBar
        count={selected.size}
        downloadLabelKey="bulk_download_selected_zip"
        onDownload={() =>
          void requestBulkDownload(
            items.filter((r) => selected.has(r.uuid)),
            `assessment-results-export-${Date.now()}.zip`,
          )
        }
        onDelete={() => void onDeleteSelected()}
        testIdPrefix="ar"
      />
      <ul>
        {visible.map((r) => (
          <li key={r.uuid} data-testid="ar-item">
            <input
              type="checkbox"
              checked={selected.has(r.uuid)}
              onChange={() => toggleSelected(r.uuid)}
              aria-label={t('bulk_select_item', { title: r.artifact.metadata.title })}
              data-testid="ar-select-item"
            />{' '}
            <Link to={`/assessment-results/${r.uuid}`}>{r.artifact.metadata.title}</Link>{' '}
            <small>({r.origin})</small>{' '}
            {keywordsOf(r).map((k) => (
              <small key={k} className="keyword-chip" data-testid="ar-keyword">
                🏷️ {k}
              </small>
            ))}{' '}
            <ResultSummaryLine summary={resultSummary(r.artifact)} />{' '}
            <ComplianceBadge
              report={complianceByUuid.get(r.uuid)}
              title={r.artifact.metadata.title}
            />{' '}
            <IdentityBadge record={r} others={identityGroups.get(r.uuid)} />{' '}
            <button
              type="button"
              onClick={() => void remove(r.uuid)}
              aria-label={t('ap_delete', { title: r.artifact.metadata.title })}
            >
              🗑️
            </button>
          </li>
        ))}
      </ul>
      {bulkExportDialog}
      {identityDialog}
    </main>
  );
}
