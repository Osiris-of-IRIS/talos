// Load the example, save the environment as a zip and load one, each with its message. Decision IDs: ADR-0081, ADR-0042, ADR-0063.
import { useState } from 'react';
import { downloadBlob } from '@/data/fileIo';
import type { WorkspaceLoadMode } from '@/models/assetWorkspaceMerge';
import { useI18n } from '@/shared/i18n';
import { logger } from '@/shared/logger';
import { useToast } from '@/shared/toast';
import { useEnvironmentStore } from './environmentStore';
import type { ExampleLoadKind, ExampleLoadResult } from './exampleWorkspace';

const textOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function useEnvironmentActions() {
  const { t } = useI18n();
  const { showToast } = useToast();
  const loading = useEnvironmentStore((s) => s.phase !== 'idle');
  const [saving, setSaving] = useState(false);

  function exampleMessage(kind: ExampleLoadKind, r: ExampleLoadResult): string {
    const { added, kept, reset } = r.documents;
    const count = String(r.workspace.assets.length);
    const typeCount = String(r.workspace.assetTypes.length);
    const assets =
      kind === 'merge'
        ? t('assets_example_loaded_merge', {
            added: String(r.assets.added),
            typesAdded: String(r.assetTypes.added),
            skipped: String(r.assets.skipped),
            kept: String(r.assets.keptUserEdits),
          })
        : t(`assets_example_loaded_${kind}`, { count, typeCount });
    return `${assets} ${t('assets_example_documents', { added: String(added), kept: String(kept), reset: String(reset) })}`;
  }

  /** `fresh`: there is nothing it could be merged with. */
  async function loadExample(mode: WorkspaceLoadMode, fresh: boolean): Promise<void> {
    try {
      const result = await useEnvironmentStore.getState().loadExample(mode);
      showToast(exampleMessage(fresh ? 'fresh' : mode, result), 'success');
    } catch (error) {
      showToast(t('assets_example_load_failed', { detail: textOf(error) }), 'error');
    }
  }

  async function save(): Promise<void> {
    setSaving(true);
    try {
      const { buildEnvironmentZip } = await import('@/data/environment');
      const { bytes, counts } = await buildEnvironmentZip();
      downloadBlob(new Blob([bytes], { type: 'application/zip' }), `talos-environment-${new Date().toISOString().slice(0, 10)}.zip`);
      showToast(t('environment_saved', counts), 'success');
    } catch (error) {
      logger.error('Environment could not be saved', ['ADR-0081'], { error: textOf(error) });
      showToast(t('environment_save_failed', { detail: textOf(error) }), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function loadFile(file: File): Promise<void> {
    try {
      const { added, kept, assets, failed } = await useEnvironmentStore.getState().loadFile(new Uint8Array(await file.arrayBuffer()));
      showToast(t('environment_loaded', { file: file.name, added, kept, assets }), 'success');
      if (failed.length > 0) showToast(t('environment_documents_failed', { files: failed.join(', ') }), 'warning');
    } catch (error) {
      const code = (error as { code?: unknown } | null)?.code;
      logger.error('Environment could not be loaded', ['ADR-0081'], { error: textOf(error) });
      const reason = typeof code === 'string' ? t(`environment_refused_${code}`) : textOf(error);
      showToast(t('environment_load_failed', { file: file.name, reason }), 'error');
    }
  }

  return { loadExample, save, loadFile, busy: loading || saving };
}
