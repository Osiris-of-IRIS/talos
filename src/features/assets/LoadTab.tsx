// "Load and save" on the Assets page: the example, the whole environment, and asset lists as CSV or JSON (ADR-0106 §4).
// Decision IDs: ADR-0026, ADR-0031, ADR-0042, ADR-0081, ADR-0106.
import { useId, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { downloadAssetWorkspaceJson } from '@/data/bulkExport';
import { FaqHint } from '@/features/faq/FaqHint';
import type { WorkspaceLoadMode } from '@/models/assetWorkspaceMerge';
import { FileField } from '@/shared/form/FileField';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { errorMessage } from '@/shared/messages';
import { Modal } from '@/shared/Modal';
import { useToast } from '@/shared/toast';
import { withoutFilter } from './filterParams';
import { KeepData } from './KeepData';
import { useAssetsStore } from './store';
import { useEnvironmentActions } from './useEnvironmentActions';

export function LoadTab() {
  const { t } = useI18n();
  const hints = useId();
  const { showToast } = useToast();
  const { assets, assetTypes, loading, importCsvTrio, importJson } = useAssetsStore();
  const [files, setFiles] = useState<Record<'types' | 'assets' | 'mappings' | 'json', File | null>>({ types: null, assets: null, mappings: null, json: null });
  const choose = (name: keyof typeof files) => (file: File | null) => setFiles((f) => ({ ...f, [name]: file }));
  // Replace/merge choice for the example environment (ADR-0042); only asked when there is
  // something to replace or merge with.
  const [exampleDialogOpen, setExampleDialogOpen] = useState(false);
  const environment = useEnvironmentActions();
  const [, setParams] = useSearchParams();
  /** Another list took the place of the old one: show it, without the filters of the old one. */
  const showList = () => setParams((before) => withoutFilter(before, 'tab'), { replace: true });
  const environmentInput = useRef<HTMLInputElement>(null);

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
      showList();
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
      showList();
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

  return (
    <>
      {!loading && assets.length === 0 && (
        <p data-testid="assets-empty">
          <Icon name="empty" /> {t('assets_empty')}
        </p>
      )}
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

      <fieldset aria-describedby={`${hints}-csv`}>
        <legend>{t('assets_upload_button')}</legend>
        <p>
          <small id={`${hints}-csv`}>{t('assets_upload_hint')}</small>
        </p>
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
        </button>{' '}
        {assets.length > 0 && (
          <button type="button" onClick={() => downloadAssetWorkspaceJson(assetTypes, assets, `asset-workspace-${Date.now()}.json`)} data-testid="assets-download-json">
            <Icon name="download" /> {t('assets_download_json_button')}
          </button>
        )}
      </fieldset>
    </>
  );
}
