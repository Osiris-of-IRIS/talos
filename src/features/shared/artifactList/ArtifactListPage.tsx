// The list page of every OSCAL document type (ADR-0077): upload, run filter, selection with bulk actions, and rows of one
// design. A list page passes what is special to its type. Decision IDs: ADR-0077, ADR-0004, ADR-0027, ADR-0040, ADR-0043, ADR-0057, ADR-0079.
import { errorMessage } from '@/shared/messages';
import { useCallback, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { StoreApi, UseBoundStore } from 'zustand';
import type { StoredArtifact } from '@/data/db';
import type { OscalArtifact, OscalArtifactType } from '@/models/oscalBase';
import { useI18n } from '@/shared/i18n';
import { formatImportWarnings } from '@/shared/importMessages';
import { useToast } from '@/shared/toast';
import { useRunFilter } from '../assessment/useRunFilter';
import type { ListFilter } from '../assessment/useSspFilter';
import { BulkActionsBar } from '../BulkActionsBar';
import { DOCUMENT_ICON } from '../documentPath';
import { useRecordsCompliance } from '../compliance/useCompliance';
import { useBulkExportDownload, useExportDownload } from '../compliance/useExportDownload';
import type { ArtifactStoreState } from '../createArtifactStore';
import { useArtifactUpload } from '../identity/useArtifactUpload';
import { useIdentityGroups } from '../identity/useIdentityGroups';
import { Icon } from '@/shared/icon/Icon';
import { ArtifactRow, type RowAction, type RowContent } from './ArtifactRow';
import './artifactList.css';

interface Props<T extends OscalArtifact> {
  useStore: UseBoundStore<StoreApi<ArtifactStoreState<T>>>;
  type: OscalArtifactType;
  /** Start of the test ids. */
  name: string;
  /** Address of the list; a document is below it. Also the name of the zip. */
  path: string;
  heading: string;
  empty: string;
  hint?: ReactNode;
  /** What needs attention, above the hint: a block of its own. */
  notice?: ReactNode;
  /** Links before the upload button. */
  actions?: ReactNode;
  uploadLabel?: string;
  /** Lists of assessments have a filter by audit run; what can be done with the chosen run. */
  runActions?: (keyword: string, records: StoredArtifact<T>[]) => ReactNode;
  /** Limits the list from outside, e.g. to one SSP (ADR-0079). */
  filter?: ListFilter<T>;
  bulkActions?: (uuids: string[]) => ReactNode;
  /** What is special to a row of this type. The same function as long as it says the same: a new one draws all rows again. */
  row?: (record: StoredArtifact<T>) => RowContent;
}

export function ArtifactListPage<T extends OscalArtifact>(props: Props<T>) {
  const { useStore, type, name, path, heading, empty, hint, notice, actions, uploadLabel, runActions, filter, bulkActions, row } = props;
  const { t } = useI18n();
  // Read through a ref so a re-created `t` never re-fires the import-warning toast effect.
  const tRef = useRef(t);
  tRef.current = t;
  const { showToast } = useToast();
  const { items, loading, error, warnings, selected, load, importFromText, remove, toggleSelected, selectAll, removeMany } = useStore();
  const fileInput = useRef<HTMLInputElement>(null);
  const page = useRef<HTMLElement>(null);
  const inFilter = useMemo(() => (filter ? items.filter((r) => filter.matches?.(r)) : items), [items, filter]);
  const runs = useRunFilter(inFilter, name, runActions);
  const visible = runActions ? runs.visible : inFilter;
  const complianceByUuid = useRecordsCompliance(items);
  const { requestDownload, dialog: exportDialog } = useExportDownload();
  const { requestBulkDownload, dialog: bulkExportDialog } = useBulkExportDownload();
  const { onFileChange, dialog: identityDialog } = useArtifactUpload(type, importFromText);
  const identityGroups = useIdentityGroups(items);

  useEffect(() => {
    void load();
  }, [load]);
  // The store's own error and warnings, so that one set by any caller surfaces. Both are new values every time.
  useEffect(() => {
    if (error) showToast(errorMessage(tRef.current, error), 'error');
  }, [error, showToast]);
  useEffect(() => {
    if (warnings.length > 0) showToast(formatImportWarnings(tRef.current, warnings), 'warning');
  }, [warnings, showToast]);

  // Deleting takes the button with the focus away: it goes to the row that moves up.
  const focusRow = useRef<number | null>(null);
  useEffect(() => {
    if (focusRow.current === null || loading) return;
    const menus = page.current?.querySelectorAll<HTMLElement>('[data-testid="list-menu-toggle"]') ?? [];
    (menus[Math.min(focusRow.current, menus.length - 1)] ?? page.current?.querySelector('h1'))?.focus();
    focusRow.current = null;
  }, [visible, loading]);

  async function deleteOne(record: StoredArtifact<T>) {
    if (!globalThis.confirm(t('list_delete_confirm', { title: record.artifact.metadata.title }))) return;
    focusRow.current = visible.indexOf(record);
    await remove(record.uuid);
  }
  // Rows get one function for good, which always finds the current state.
  const act = (action: RowAction, record: StoredArtifact<T>) => {
    if (action === 'toggle') toggleSelected(record.uuid);
    else if (action === 'download') void requestDownload(record);
    else void deleteOne(record);
  };
  const actRef = useRef(act);
  actRef.current = act;
  const onAction = useCallback((action: RowAction, record: StoredArtifact<OscalArtifact>) => actRef.current(action, record as StoredArtifact<T>), []);

  // A filter protects what it hides.
  const chosen = visible.filter((r) => selected.has(r.uuid));
  async function deleteChosen() {
    if (!globalThis.confirm(t('bulk_delete_confirm', { count: String(chosen.length) }))) return;
    await removeMany(chosen.map((r) => r.uuid));
  }

  return (
    <main className="artifact-list" data-testid={`${name}-list`} ref={page}>
      <p>
        <Link to="/">← {t('app_title')}</Link>
      </p>
      <h1 tabIndex={-1}>
        <Icon name={DOCUMENT_ICON[type]} /> {heading}
      </h1>
      {notice}
      {hint && <p>{hint}</p>}
      <div className="artifact-list-actions">
        {actions}
        <button type="button" onClick={() => fileInput.current?.click()}>
          <Icon name="upload" /> {uploadLabel ?? t('common_upload_oscal')}
        </button>
        <input ref={fileInput} type="file" accept="application/json,.json" onChange={onFileChange} data-testid={`${name}-upload-input`} hidden />
      </div>
      {filter && (
        <p data-testid="list-filter">
          {t('list_only_ssp', { title: filter.title })} <Link to={`/${path}`}>{t('list_show_all')}</Link>
        </p>
      )}
      {runActions && runs.bar}
      {filter?.matches && items.length > 0 && inFilter.length === 0 && <p data-testid={`${name}-filter-none`}><Icon name="empty" /> {t('list_filter_none')}</p>}
      {loading && items.length === 0 && <p>{t('common_loading')}</p>}
      {!loading && items.length === 0 && <p data-testid={`${name}-empty`}><Icon name="empty" /> {empty}</p>}
      {visible.length > 0 && (
        <p>
          <label>
            <input
              type="checkbox"
              checked={chosen.length === visible.length}
              onChange={() => selectAll(visible.map((r) => r.uuid))}
              data-testid={`${name}-select-all`}
            />{' '}
            {t('bulk_select_all')}
          </label>
        </p>
      )}
      <BulkActionsBar
        count={chosen.length}
        downloadLabelKey="bulk_download_selected_zip"
        onDownload={() => void requestBulkDownload(chosen, `${path}-export-${Date.now()}.zip`)}
        onDelete={() => void deleteChosen()}
        testIdPrefix={name}
      >
        {bulkActions?.(chosen.map((r) => r.uuid))}
      </BulkActionsBar>
      <ul>
        {visible.map((record) => (
          <ArtifactRow
            key={record.uuid}
            record={record}
            name={name}
            to={`/${path}/${record.uuid}`}
            contentOf={row as ((record: StoredArtifact<OscalArtifact>) => RowContent) | undefined}
            compliance={complianceByUuid.get(record.uuid)}
            others={identityGroups.get(record.uuid)}
            selected={selected.has(record.uuid)}
            onAction={onAction}
          />
        ))}
      </ul>
      {exportDialog}
      {bulkExportDialog}
      {identityDialog}
    </main>
  );
}
