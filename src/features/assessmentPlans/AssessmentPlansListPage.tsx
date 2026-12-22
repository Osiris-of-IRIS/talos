// Assessment Plans list: upload, assistant, filter by run keyword, zip of a whole run, bulk actions.
// Decision IDs: ADR-0057, ADR-0045, ADR-0027, ADR-0040, ADR-0043.
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAssessmentPlansStore } from './store';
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
import { keywordsOf, withKeyword } from '@/data/assessmentTags';
import { useRunFilter } from '@/features/shared/assessment/useRunFilter';
import { ArtifactRepository } from '@/data/artifactRepository';
import { createResultsForPlans, plansWithoutResults } from '@/features/assessmentResults/createResults';
import type { AssessmentResults } from '@/models/assessmentResults';

export function AssessmentPlansListPage() {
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
  } = useAssessmentPlansStore();
  const fileInput = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  // "Record results for this run" (ADR-0058 §1): one results document per plan of the run that has none yet.
  async function recordRunResults(keyword: string) {
    setCreating(true);
    try {
      const existing =
        await ArtifactRepository.forType<AssessmentResults>('assessmentResults').getAll();
      const todo = plansWithoutResults(withKeyword(items, keyword), existing);
      const { created, blocked } = await createResultsForPlans(todo);
      showToast(
        t('ar_run_created_toast', {
          count: String(created.length),
          skipped: String(withKeyword(items, keyword).length - todo.length),
          blocked: String(blocked.length),
        }),
        blocked.length > 0 ? 'warning' : 'info',
      );
      if (created.length > 0) navigate('/assessment-results');
    } finally {
      setCreating(false);
    }
  }
  const { visible, bar } = useRunFilter(items, 'ap', (keyword) => (
    <button
      type="button"
      disabled={creating}
      onClick={() => void recordRunResults(keyword)}
      data-testid="ap-run-record-results"
    >
      ✅ {t('ar_run_record')}
    </button>
  ));
  const complianceByUuid = useRecordsCompliance(items);
  const { requestBulkDownload, dialog: bulkExportDialog } = useBulkExportDownload();
  const { onFileChange, dialog: identityDialog } = useArtifactUpload(
    'assessmentPlan',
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
    <main data-testid="ap-list">
      <p>
        <Link to="/">← {t('app_title')}</Link>
      </p>
      <h1>📋 {t('landing_feature_assessment_plans')}</h1>

      <div>
        <Link to="/assessment-plans/assistant" data-testid="ap-assistant-link">
          ✦ {t('ap_assistant_link')}
        </Link>{' '}
        <button type="button" onClick={() => fileInput.current?.click()}>
          ⭱ {t('common_upload_oscal')}
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          onChange={onFileChange}
          data-testid="ap-upload-input"
          hidden
        />
      </div>

      {bar}

      {loading && <p>{t('common_loading')}</p>}
      {!loading && items.length === 0 && <p data-testid="ap-empty">📂 {t('ap_empty')}</p>}

      {visible.length > 0 && (
        <p>
          <label>
            <input
              type="checkbox"
              checked={allSelected}
              onChange={() => selectAll(visible.map((r) => r.uuid))}
              data-testid="ap-select-all"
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
            `assessment-plans-export-${Date.now()}.zip`,
          )
        }
        onDelete={() => void onDeleteSelected()}
        testIdPrefix="ap"
      />

      <ul>
        {visible.map((r) => (
          <li key={r.uuid} data-testid="ap-item">
            <input
              type="checkbox"
              checked={selected.has(r.uuid)}
              onChange={() => toggleSelected(r.uuid)}
              aria-label={t('bulk_select_item', { title: r.artifact.metadata.title })}
              data-testid="ap-select-item"
            />{' '}
            <Link to={`/assessment-plans/${r.uuid}`}>{r.artifact.metadata.title}</Link>{' '}
            <small>({r.origin})</small>{' '}
            {keywordsOf(r).map((k) => (
              <small key={k} className="keyword-chip" data-testid="ap-keyword">
                🏷️ {k}
              </small>
            ))}{' '}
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
