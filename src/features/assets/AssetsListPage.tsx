// Asset-list upload + overview — the SSP-bootstrap assistant's input data. Decision IDs: ADR-0026, ADR-0027, ADR-0031, ADR-0042, ADR-0063, ADR-0079, ADR-0081.
import { errorMessage, messageText } from '@/shared/messages';
import { useEffect, useId, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { KeepData } from './KeepData';
import { useAssetsStore } from './store';
import { useI18n } from '@/shared/i18n';
import { useToast } from '@/shared/toast';
import { downloadAssetsAsCsv, downloadAssetWorkspaceJson } from '@/data/bulkExport';
import { BulkActionsBar } from '@/features/shared/BulkActionsBar';
import { Modal } from '@/shared/Modal';
import { StackableTable, StackCell, StackRow } from '@/features/shared/StackableTable';
import { MissingLibraryCatalogs } from '@/features/shared/references/MissingLibraryCatalogs';
import type { WorkspaceLoadMode } from '@/models/assetWorkspaceMerge';
import { FileField } from '@/shared/form/FileField';
import { FaqHint } from '@/features/faq/FaqHint';
import { Icon } from '@/shared/icon/Icon';
import { EnvironmentStatus } from './EnvironmentStatus';
import { useEnvironmentStore } from './environmentStore';
import { useEnvironmentActions } from './useEnvironmentActions';

export function AssetsListPage() {
  const { t } = useI18n();
  const hints = useId();
  const { showToast } = useToast();
  const {
    assets,
    assetTypes,
    loading,
    error,
    warnings,
    selected,
    load,
    importCsvTrio,
    importJson,
    clear,
    toggleSelected,
    selectAll,
    removeMany,
  } = useAssetsStore();
  const [files, setFiles] = useState<Record<'types' | 'assets' | 'mappings' | 'json', File | null>>({ types: null, assets: null, mappings: null, json: null });
  const choose = (name: keyof typeof files) => (file: File | null) => setFiles((f) => ({ ...f, [name]: file }));
  const [searchParams, setSearchParams] = useSearchParams();
  // Replace/merge choice for the example environment (ADR-0042); only asked when there is
  // something to replace or merge with.
  const [exampleDialogOpen, setExampleDialogOpen] = useState(false);
  const environment = useEnvironmentActions();
  const tRef = useRef(t); // a new language does not say old messages again
  tRef.current = t;
  const { phase, loads } = useEnvironmentStore();
  const environmentInput = useRef<HTMLInputElement>(null);
  // Cross-page deep link (ADR-0031): an SSP detail page's inventory-item links here with
  // ?asset=<id> to jump straight to that one asset instead of re-searching the whole list.
  const assetFilter = searchParams.get('asset');

  useEffect(() => {
    void load();
  }, [load]);

  // Reacts to the store's own error/warnings state (not just this component's own upload calls)
  // so a warning/error set by any caller — including a test driving the store directly — still
  // surfaces. Both fields are freshly-created values whenever the store sets them (a new array,
  // or reset to null/[] first), so this never misses a repeated identical result.
  useEffect(() => {
    if (error) showToast(errorMessage(tRef.current, error), 'error');
  }, [error, showToast]);

  useEffect(() => {
    if (warnings.length > 0) showToast(warnings.map((w) => messageText(tRef.current, w)).join(' '), 'warning');
  }, [warnings, showToast]);

  async function onUpload() {
    const { types: typesFile, assets: assetsFile, mappings: mappingsFile } = files;
    if (!typesFile || !assetsFile || !mappingsFile) {
      showToast(t('assets_upload_missing_files'), 'error');
      return;
    }
    try {
      const [typesText, assetsText, mappingsText] = await Promise.all([
        typesFile.text(),
        assetsFile.text(),
        mappingsFile.text(),
      ]);
      await importCsvTrio(typesText, assetsText, mappingsText);
    } catch (err) {
      showToast(errorMessage(t, err), 'error');
    } finally {
      setFiles((f) => ({ ...f, types: null, assets: null, mappings: null }));
    }
  }

  async function onUploadJson() {
    const file = files.json;
    if (!file) {
      showToast(t('assets_upload_missing_files'), 'error');
      return;
    }
    try {
      await importJson(await file.text());
    } catch (err) {
      showToast(errorMessage(t, err), 'error');
    } finally {
      choose('json')(null);
    }
  }

  function runLoadExample(mode: WorkspaceLoadMode, fresh: boolean) {
    setExampleDialogOpen(false);
    void environment.loadExample(mode, fresh);
  }

  function onLoadExample() {
    if (assets.length > 0 || assetTypes.length > 0) {
      setExampleDialogOpen(true);
    } else {
      runLoadExample('merge', true);
    }
  }

  function onClear() {
    if (globalThis.confirm(t('assets_clear_confirm'))) {
      void clear();
    }
  }

  function onDownloadSelected() {
    downloadAssetsAsCsv(
      assets.filter((a) => selected.has(a.assetId)),
      `assets-export-${Date.now()}.csv`,
    );
  }

  function onDownloadJson() {
    downloadAssetWorkspaceJson(assetTypes, assets, `asset-workspace-${Date.now()}.json`);
  }

  async function onDeleteSelected() {
    if (!globalThis.confirm(t('bulk_delete_confirm', { count: String(selected.size) }))) return;
    await removeMany([...selected]);
  }

  function showAllAssets() {
    setSearchParams((params) => {
      const next = new URLSearchParams(params);
      next.delete('asset');
      return next;
    });
  }

  const typesByUuid = new Map(assetTypes.map((at) => [at.uuid, at]));
  const visibleAssets = assetFilter ? assets.filter((a) => a.assetId === assetFilter) : assets;
  const withResponsible = assets.some((a) => a.responsible);
  const allSelected = visibleAssets.length > 0 && visibleAssets.every((a) => selected.has(a.assetId));

  const selectAllBox = (testId: string, label?: string) => (
    <input type="checkbox" checked={allSelected} onChange={() => selectAll(visibleAssets.map((a) => a.assetId))} aria-label={label} data-testid={testId} />
  );

  return (
    <main data-testid="assets-page">
      <p>
        <Link to="/">← {t('app_title')}</Link>
      </p>
      <h1><Icon name="assets" /> {t('assets_page_heading')}</h1>
      <p>
        <small>{t('assets_upload_hint')}</small>
      </p>

      <p>
        <button
          type="button"
          onClick={onLoadExample}
          disabled={environment.busy || loading}
          data-testid="assets-load-example"
          aria-describedby={`${hints}-example`}
        >
          <Icon name="upload" /> {t('assets_example_button')}
        </button>{' '}
        <small id={`${hints}-example`}>{t('assets_example_hint')}</small>
      </p>
      <EnvironmentStatus />
      {/* While they are loaded anyway, there is nothing to import. */}
      {phase === 'idle' && <MissingLibraryCatalogs refreshKey={loads} />}

      <Modal open={exampleDialogOpen} onClose={() => setExampleDialogOpen(false)} title={t('assets_example_dialog_title')}>
        <div data-testid="assets-example-dialog">
          <p>
            {t('assets_example_dialog_intro', {
              count: String(assets.length),
              typeCount: String(assetTypes.length),
            })}
          </p>
          <p>
            <button type="button" onClick={() => runLoadExample('merge', false)} data-testid="assets-example-merge" aria-describedby={`${hints}-merge`}>
              {t('assets_example_merge')}
            </button>{' '}
            <small id={`${hints}-merge`}>{t('assets_example_merge_hint')}</small>
          </p>
          <p>
            <button type="button" onClick={() => runLoadExample('replace', false)} data-testid="assets-example-replace" aria-describedby={`${hints}-replace`}>
              {t('assets_example_replace')}
            </button>{' '}
            <small id={`${hints}-replace`}>{t('assets_example_replace_hint')}</small>
          </p>
          <p>
            <button type="button" onClick={() => setExampleDialogOpen(false)} data-testid="assets-example-cancel">
              {t('common_cancel')}
            </button>
          </p>
        </div>
      </Modal>

      <fieldset aria-describedby={`${hints}-environment`}>
        <legend>{t('environment_legend')}</legend>
        <p>
          <small id={`${hints}-environment`}>{t('environment_hint')}</small> <FaqHint about="data-lost" />
        </p>
        <button type="button" data-testid="environment-save" disabled={environment.busy} onClick={() => void environment.save()}>
          <Icon name="download" /> {t('environment_save')}
        </button>{' '}
        <button type="button" data-testid="environment-load" disabled={environment.busy} onClick={() => environmentInput.current?.click()}>
          <Icon name="upload" /> {t('environment_load')}
        </button>
        <input
          ref={environmentInput}
          type="file"
          accept=".zip,application/zip"
          hidden
          data-testid="environment-load-input"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void environment.loadFile(file);
          }}
        />
        <KeepData />
      </fieldset>

      <fieldset>
        <legend>{t('assets_upload_button')}</legend>
        <FileField label={t('assets_upload_types_label')} accept=".csv,text/csv" file={files.types} onFile={choose('types')} disabled={environment.busy} dataTestId="assets-upload-types" />
        <FileField label={t('assets_upload_assets_label')} accept=".csv,text/csv" file={files.assets} onFile={choose('assets')} disabled={environment.busy} dataTestId="assets-upload-assets" />
        <FileField label={t('assets_upload_mappings_label')} accept=".csv,text/csv" file={files.mappings} onFile={choose('mappings')} disabled={environment.busy} dataTestId="assets-upload-mappings" />
        <button type="button" onClick={() => void onUpload()} data-testid="assets-upload-submit">
          <Icon name="upload" /> {t('assets_upload_button')}
        </button>
      </fieldset>

      <fieldset aria-describedby={`${hints}-json`}>
        <legend>{t('assets_upload_json_button')}</legend>
        <p>
          <small id={`${hints}-json`}>{t('assets_upload_json_hint')}</small>
        </p>
        <FileField label={t('assets_upload_json_label')} accept=".json,application/json" file={files.json} onFile={choose('json')} disabled={environment.busy} dataTestId="assets-upload-json" />
        <button type="button" onClick={() => void onUploadJson()} data-testid="assets-upload-json-submit">
          <Icon name="upload" /> {t('assets_upload_json_button')}
        </button>
      </fieldset>

      {loading && <p>{t('common_loading')}</p>}

      {!loading && assets.length === 0 && <p data-testid="assets-empty"><Icon name="empty" /> {t('assets_empty')}</p>}

      {assets.length > 0 && (
        <>
          <p data-testid="assets-count">
            {t('assets_count', { count: String(assets.length), typeCount: String(assetTypes.length) })}
          </p>
          <div className="button-row">
          <Link to="/architecture" className="button-link" data-testid="assets-architecture">
            <Icon name="architecture" /> {t('assets_architecture')}
          </Link>
          <button type="button" onClick={onClear} data-testid="assets-clear">
            <Icon name="delete" /> {t('assets_clear_button')}
          </button>
          <button type="button" onClick={onDownloadJson} data-testid="assets-download-json">
            <Icon name="download" /> {t('assets_download_json_button')}
          </button>
          </div>

          {assetFilter && (
            <p role="status" data-testid="assets-filter-banner">
              <Icon name="search" /> {t('assets_filter_showing', { assetId: assetFilter })}{' '}
              <button type="button" onClick={showAllAssets} data-testid="assets-filter-clear">
                {t('assets_filter_show_all')}
              </button>
            </p>
          )}

          <BulkActionsBar
            count={selected.size}
            downloadLabelKey="bulk_download_selected_csv"
            onDownload={onDownloadSelected}
            onDelete={() => void onDeleteSelected()}
            testIdPrefix="assets"
          />

          <StackableTable
            testId="assets-table"
            compact
            columns={[
              { spoken: t('bulk_select_all'), control: selectAllBox('assets-select-all', t('bulk_select_all')) },
              t('assets_table_col_name'),
              t('assets_table_col_type'),
              t('assets_table_col_sensitivity'),
              ...(withResponsible ? [t('resp_heading')] : []),
            ]}
            whenStacked={
              <label>
                {selectAllBox('assets-select-all-stacked')} {t('bulk_select_all')}
              </label>
            }
          >
            {visibleAssets.map((a) => (
              <StackRow key={a.assetId} data-testid="assets-row">
                <StackCell>
                  <input
                    type="checkbox"
                    checked={selected.has(a.assetId)}
                    onChange={() => toggleSelected(a.assetId)}
                    aria-label={t('bulk_select_item', { title: a.name })}
                    data-testid="assets-select-item"
                  />
                </StackCell>
                <StackCell label={t('assets_table_col_name')}>{a.name}</StackCell>
                <StackCell label={t('assets_table_col_type')}>{typesByUuid.get(a.assetType)?.title ?? a.assetType}</StackCell>
                <StackCell label={t('assets_table_col_sensitivity')}>{a.securitySensitivityLevel}</StackCell>
                {withResponsible && <StackCell label={t('resp_heading')}>{a.responsible ?? '—'}</StackCell>}
              </StackRow>
            ))}
          </StackableTable>
        </>
      )}
    </main>
  );
}
