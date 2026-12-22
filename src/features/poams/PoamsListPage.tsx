// POA&M list: upload, run filter and run zip, open/overdue/closed counts, bulk actions. POA&Ms are
// created from assessment results. Decision IDs: ADR-0059, ADR-0057, ADR-0027.
import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { usePoamsStore } from './store';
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
import { poamSummary } from '@/data/poamGeneration';
import { PoamSummaryLine } from './PoamSummaryLine';

export function PoamsListPage() {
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
  } = usePoamsStore();
  const fileInput = useRef<HTMLInputElement>(null);
  const { visible, bar } = useRunFilter(items, 'poam');
  const complianceByUuid = useRecordsCompliance(items);
  const { requestBulkDownload, dialog: bulkExportDialog } = useBulkExportDownload();
  const { onFileChange, dialog: identityDialog } = useArtifactUpload(
    'planOfActionAndMilestones',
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
    <main data-testid="poam-list">
      <p>
        <Link to="/">← {t('app_title')}</Link>
      </p>
      <h1>🛠️ {t('landing_feature_poams')}</h1>
      <p>
        <small>{t('poam_list_hint')}</small>{' '}
        <Link to="/assessment-results">✅ {t('landing_feature_assessment_results')}</Link>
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
          data-testid="poam-upload-input"
          hidden
        />
      </div>
      {bar}
      {loading && <p>{t('common_loading')}</p>}
      {!loading && items.length === 0 && <p data-testid="poam-empty">📂 {t('poam_empty')}</p>}
      {visible.length > 0 && (
        <p>
          <label>
            <input
              type="checkbox"
              checked={allSelected}
              onChange={() => selectAll(visible.map((r) => r.uuid))}
              data-testid="poam-select-all"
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
            `poams-export-${Date.now()}.zip`,
          )
        }
        onDelete={() => void onDeleteSelected()}
        testIdPrefix="poam"
      />
      <ul>
        {visible.map((r) => (
          <li key={r.uuid} data-testid="poam-item">
            <input
              type="checkbox"
              checked={selected.has(r.uuid)}
              onChange={() => toggleSelected(r.uuid)}
              aria-label={t('bulk_select_item', { title: r.artifact.metadata.title })}
              data-testid="poam-select-item"
            />{' '}
            <Link to={`/poams/${r.uuid}`}>{r.artifact.metadata.title}</Link>{' '}
            <small>({r.origin})</small>{' '}
            {keywordsOf(r).map((k) => (
              <small key={k} className="keyword-chip" data-testid="poam-keyword">
                🏷️ {k}
              </small>
            ))}{' '}
            <PoamSummaryLine summary={poamSummary(r.artifact)} />{' '}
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
