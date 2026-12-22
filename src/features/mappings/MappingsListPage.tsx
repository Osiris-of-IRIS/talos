// Mapping collections: list, upload, download, delete (read-only, PO Q11). Decision IDs: ADR-0071, ADR-0043, ADR-0027, ADR-0075.
import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useMappingsStore } from './store';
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
import { LanguageNote } from '@/features/shared/LanguageNote';
import { getDocumentLanguage } from '@/models/documentProps';
import { starchartPath } from '@/features/starchart/path';
import { BulkActionsBar } from '@/features/shared/BulkActionsBar';

export function MappingsListPage() {
  const { t } = useI18n();
  // Read through a ref so a re-created `t` never re-fires the import-warning toast effect.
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
  } = useMappingsStore();
  const fileInput = useRef<HTMLInputElement>(null);
  // Per-row OSCAL compliance, validate-on-export, and the post-import compliance warning (ADR-0040).
  const complianceByUuid = useRecordsCompliance(items);
  const { requestBulkDownload, dialog: bulkExportDialog } = useBulkExportDownload();
  // Identity-aware upload (ADR-0043): dialog, outcome toast, post-import compliance warning (ADR-0040).
  const { onFileChange, dialog: identityDialog } = useArtifactUpload(
    'mappingCollection',
    importFromText,
  );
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
    void requestBulkDownload(records, `mappings-export-${Date.now()}.zip`);
  }

  async function onDeleteSelected() {
    if (!globalThis.confirm(t('bulk_delete_confirm', { count: String(selected.size) }))) return;
    await removeMany([...selected]);
  }

  const allSelected = items.length > 0 && items.every((r) => selected.has(r.uuid));

  return (
    <main data-testid="mapping-list">
      <p>
        <Link to="/">← {t('app_title')}</Link>
      </p>
      <h1>🔀 {t('landing_feature_mappings')}</h1>
      <p>
        <small>{t('mapping_readonly_hint')}</small>
      </p>

      <div>
        <button type="button" onClick={() => fileInput.current?.click()}>
          ⭱ {t('mapping_upload')}
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          hidden
          data-testid="mapping-upload-input"
          onChange={onFileChange}
        />
      </div>

      {loading && <p>{t('common_loading')}</p>}
      {!loading && items.length === 0 && <p data-testid="mapping-empty">📂 {t('mapping_empty')}</p>}

      {items.length > 0 && (
        <p>
          <label>
            <input
              type="checkbox"
              checked={allSelected}
              onChange={() => selectAll(items.map((r) => r.uuid))}
              data-testid="mapping-select-all"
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
        testIdPrefix="mapping"
      >
        <Link className="button-link" to={starchartPath([...selected])} data-testid="mapping-starchart-selected">
          ✨ {t('starchart_open_selected')}
        </Link>
      </BulkActionsBar>

      <ul>
        {items.map((r) => (
          <li key={r.uuid} data-testid="mapping-item">
            <input
              type="checkbox"
              checked={selected.has(r.uuid)}
              onChange={() => toggleSelected(r.uuid)}
              aria-label={t('bulk_select_item', { title: r.artifact.metadata.title })}
              data-testid="mapping-select-item"
            />{' '}
            <Link to={`/mappings/${r.uuid}`} data-testid="mapping-item-link">
              {r.artifact.metadata.title}
            </Link>{' '}
            <small>({r.origin})</small>{' '}
            <ComplianceBadge
              report={complianceByUuid.get(r.uuid)}
              title={r.artifact.metadata.title}
            />{' '}
            <IdentityBadge record={r} others={identityGroups.get(r.uuid)} />{' '}
            <PublishedVersionNote type="mappingCollection" record={r} compact />{' '}
            <LanguageNote language={getDocumentLanguage(r.artifact.metadata.props)} compact />{' '}
            <button
              type="button"
              aria-label={t('mapping_delete', { title: r.artifact.metadata.title })}
              onClick={() => void remove(r.uuid)}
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
