// Component-definition list + upload. Decision IDs: ADR-0006, ADR-0004, ADR-0014, ADR-0027 (feature IMPL-001).
import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useComponentDefinitionsStore } from './store';
import { useI18n } from '@/shared/i18n';
import { useToast } from '@/shared/toast';
import { formatImportWarnings } from '@/shared/importMessages';
import { useBulkExportDownload } from '@/features/shared/compliance/useExportDownload';
import { useRecordsCompliance } from '@/features/shared/compliance/useCompliance';
import { useArtifactUpload } from '@/features/shared/identity/useArtifactUpload';
import { IdentityBadge } from '@/features/shared/identity/IdentityBadge';
import { PublishedVersionNote } from '@/features/shared/identity/PublishedVersionNote';
import { useIdentityGroups } from '@/features/shared/identity/useIdentityGroups';
import { ComplianceBadge } from '@/features/shared/compliance/ComplianceBadge';
import { BulkActionsBar } from '@/features/shared/BulkActionsBar';

export function ComponentDefinitionsListPage() {
  const { t } = useI18n();
  // Read through a ref so a re-created `t` never re-fires the import-warning toast effect.
  const tRef = useRef(t);
  tRef.current = t;
  const { showToast } = useToast();
  const { items, loading, error, warnings, selected, load, importFromText, remove, toggleSelected, selectAll, removeMany } =
    useComponentDefinitionsStore();
  const fileInput = useRef<HTMLInputElement>(null);
  // Per-row OSCAL compliance, validate-on-export, and the post-import compliance warning (ADR-0040).
  const complianceByUuid = useRecordsCompliance(items);
  const { requestBulkDownload, dialog: bulkExportDialog } = useBulkExportDownload();
  // Identity-aware upload (ADR-0043): dialog, outcome toast, post-import compliance warning (ADR-0040).
  const { onFileChange, dialog: identityDialog } = useArtifactUpload('componentDefinition', importFromText);
  const identityGroups = useIdentityGroups(items);

  useEffect(() => {
    void load();
  }, [load]);

  // Reacts to the store's own error/warnings state (not just this component's own upload calls)
  // so a warning/error set by any caller — including a test driving the store directly — still
  // surfaces. Both fields are freshly-created values whenever the store sets them (a new array,
  // or reset to null/[] first), so this never misses a repeated identical result.
  useEffect(() => {
    if (error) showToast(error, 'error');
  }, [error, showToast]);

  useEffect(() => {
    if (warnings.length > 0) showToast(formatImportWarnings(tRef.current, warnings), 'warning');
  }, [warnings, showToast]);

  function onDownloadSelected() {
    const records = items.filter((r) => selected.has(r.uuid));
    void requestBulkDownload(records, `component-definitions-export-${Date.now()}.zip`);
  }

  async function onDeleteSelected() {
    if (!globalThis.confirm(t('bulk_delete_confirm', { count: String(selected.size) }))) return;
    await removeMany([...selected]);
  }

  const allSelected = items.length > 0 && items.every((r) => selected.has(r.uuid));

  return (
    <main data-testid="compdef-list">
      <p>
        <Link to="/">← {t('app_title')}</Link>
      </p>
      <h1>🧩 {t('landing_feature_component_definitions')}</h1>

      <div>
        <Link to="/component-definitions/new" data-testid="compdef-new">
          ➕ {t('cdef_new')}
        </Link>{' '}
        <button type="button" onClick={() => fileInput.current?.click()}>
          ⭱ {t('common_upload_oscal')}
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          onChange={onFileChange}
          data-testid="compdef-upload-input"
          hidden
        />
      </div>

      {loading && <p>{t('common_loading')}</p>}

      {!loading && items.length === 0 && (
        <p data-testid="compdef-empty">📂 {t('cdef_empty')}</p>
      )}

      {items.length > 0 && (
        <p>
          <label>
            <input
              type="checkbox"
              checked={allSelected}
              onChange={() => selectAll(items.map((r) => r.uuid))}
              data-testid="compdef-select-all"
            />{' '}
            {t('bulk_select_all')}
          </label>
        </p>
      )}

      <BulkActionsBar
        count={selected.size}
        downloadLabelKey="bulk_download_selected_zip"
        onDownload={onDownloadSelected}
        onDelete={() => void onDeleteSelected()}
        testIdPrefix="compdef"
      />

      <ul>
        {items.map((r) => (
          <li key={r.uuid} data-testid="compdef-item">
            <input
              type="checkbox"
              checked={selected.has(r.uuid)}
              onChange={() => toggleSelected(r.uuid)}
              aria-label={t('bulk_select_item', { title: r.artifact.metadata.title })}
              data-testid="compdef-select-item"
            />{' '}
            <Link to={`/component-definitions/${r.uuid}`}>{r.artifact.metadata.title}</Link>{' '}
            <small>({r.origin})</small>{' '}
            <ComplianceBadge report={complianceByUuid.get(r.uuid)} title={r.artifact.metadata.title} />{' '}
            <IdentityBadge record={r} others={identityGroups.get(r.uuid)} />{' '}
            <PublishedVersionNote type="componentDefinition" record={r} compact />{' '}
            <button
              type="button"
              onClick={() => void remove(r.uuid)}
              aria-label={t('cdef_delete', { title: r.artifact.metadata.title })}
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
