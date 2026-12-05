/**
 * Validate on export (ADR-0040, PO decisions backlog #3 and 2026-12-05), shared by every download
 * button:
 *  - compliant (schema + TALOS rules) → download at once;
 *  - anything else → the draft dialog names every non-compliant field (localized path + reason),
 *    including a missing creator (ADR-0019, a TALOS-rule issue — no longer a blocker); the file is
 *    downloaded only after "Download as draft", named `…-draft.json`, content unchanged.
 * The bulk variant (ADR-0027 zip) asks once for all drafts; draft entries get the same suffix.
 * Decision IDs: ADR-0040, ADR-0019, ADR-0027, ADR-0012.
 */
import { useState, type ReactNode } from 'react';
import { useToast } from '@/shared/toast';
import { defaultFilename, downloadArtifact } from '@/data/fileIo';
import { downloadArtifactsAsZip } from '@/data/bulkExport';
import {
  isDraftExport,
  planBulkExport,
  prepareExport,
  recordExport,
  type BulkExportPlan,
} from '@/data/complianceCheck';
import type { ComplianceReport } from '@/models/compliance';
import type { StoredArtifact } from '@/data/db';
import { ExportDraftDialog, type DraftEntry } from './ExportDraftDialog';

export function useExportDownload(): {
  requestDownload: (record: StoredArtifact) => Promise<void>;
  dialog: ReactNode;
} {
  const { showToast } = useToast();
  const [draft, setDraft] = useState<DraftEntry | null>(null);

  function download(record: StoredArtifact, report: ComplianceReport) {
    try {
      downloadArtifact(record, defaultFilename(record, { draft: isDraftExport(report) }));
      recordExport(record, report);
    } catch (e) {
      showToast(e instanceof Error ? e.message : String(e), 'error');
    }
  }

  async function requestDownload(record: StoredArtifact) {
    const report = await prepareExport(record);
    if (isDraftExport(report)) setDraft({ record, report });
    else download(record, report);
  }

  const dialog = draft ? (
    <ExportDraftDialog
      entries={[draft]}
      bulk={false}
      onCancel={() => setDraft(null)}
      onConfirm={() => {
        download(draft.record, draft.report);
        setDraft(null);
      }}
    />
  ) : null;

  return { requestDownload, dialog };
}

export function useBulkExportDownload(): {
  requestBulkDownload: (records: StoredArtifact[], zipFilename: string) => Promise<void>;
  dialog: ReactNode;
} {
  const [pending, setPending] = useState<{ plan: BulkExportPlan; zipFilename: string } | null>(
    null,
  );

  function run(plan: BulkExportPlan, zipFilename: string) {
    const exportable = [...plan.compliant, ...plan.drafts];
    downloadArtifactsAsZip(
      exportable.map((e) => e.record),
      zipFilename,
      { draftUuids: new Set(plan.drafts.map((d) => d.record.uuid)) },
    );
    for (const e of exportable) recordExport(e.record, e.report);
  }

  async function requestBulkDownload(records: StoredArtifact[], zipFilename: string) {
    const plan = await planBulkExport(records);
    if (plan.drafts.length === 0) run(plan, zipFilename);
    else setPending({ plan, zipFilename });
  }

  const dialog = pending ? (
    <ExportDraftDialog
      entries={pending.plan.drafts}
      bulk
      onCancel={() => setPending(null)}
      onConfirm={() => {
        run(pending.plan, pending.zipFilename);
        setPending(null);
      }}
    />
  ) : null;

  return { requestBulkDownload, dialog };
}
