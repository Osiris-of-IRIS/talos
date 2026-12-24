/**
 * Validate on export (ADR-0040, PO decisions backlog #3 and 2026-12-05), shared by every download
 * button:
 *  - compliant (schema + TALOS error rules) → download at once (normal filename); warnings such as
 *    a missing creator (PO 2026-12-06) are named once in a warning toast;
 *  - anything else → the draft dialog names every non-compliant field (localized path + reason),
 *    including a missing creator (ADR-0019, a TALOS-rule issue — no longer a blocker); the file is
 *    downloaded only after "Download as draft", named `…-draft.json`, content unchanged.
 * The bulk variant (ADR-0027 zip) asks once for all drafts; draft entries get the same suffix.
 * Both export references portably (ADR-0054 §4): the record is rewritten first, then validated and
 * written, so what is checked is what is downloaded; the stored record is unchanged.
 * Decision IDs: ADR-0040, ADR-0019, ADR-0027, ADR-0054, ADR-0012.
 */
import { errorMessage } from '@/shared/messages';
import { useState, type ReactNode } from 'react';
import { useToast } from '@/shared/toast';
import { useI18n } from '@/shared/i18n';
import { loadControlNames } from '@/data/controlNames';
import { formatIssue } from '@/shared/complianceMessages';
import { defaultFilename, downloadArtifact } from '@/data/fileIo';
import { downloadArtifactsAsZip } from '@/data/bulkExport';
import { toPortableRecord, toPortableRecords } from '@/data/portableExport';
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

function titleOf(record: StoredArtifact): string {
  return (record.artifact as { metadata?: { title?: string } }).metadata?.title || record.uuid;
}

export function useExportDownload(): {
  requestDownload: (record: StoredArtifact) => Promise<void>;
  dialog: ReactNode;
} {
  const { showToast } = useToast();
  const { t } = useI18n();
  const [draft, setDraft] = useState<DraftEntry | null>(null);

  function download(record: StoredArtifact, report: ComplianceReport) {
    try {
      const draft = isDraftExport(report);
      downloadArtifact(record, defaultFilename(record, { draft }));
      recordExport(record, report);
      // A compliant download with warnings: warn once (drafts showed them in the dialog already).
      if (!draft && report.issues.length > 0) {
        void loadControlNames(report.issues).then((nameOf) =>
          showToast(
            t('export_warnings_toast', {
              title: titleOf(record),
              warnings: report.issues.map((i) => formatIssue(t, i, nameOf)).join(' '),
            }),
            'warning',
          ),
        );
      }
    } catch (e) {
      showToast(errorMessage(t, e), 'error');
    }
  }

  async function requestDownload(stored: StoredArtifact) {
    const record = await toPortableRecord(stored);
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
  const { showToast } = useToast();
  const { t } = useI18n();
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
    const withWarnings = plan.compliant.filter((e) => e.report.issues.length > 0);
    if (withWarnings.length > 0) {
      void loadControlNames(withWarnings.flatMap((e) => e.report.issues)).then((nameOf) =>
        showToast(
          t('export_bulk_warnings_toast', {
            count: withWarnings.length,
            details: withWarnings
              .map((e) => `${titleOf(e.record)}: ${e.report.issues.map((i) => formatIssue(t, i, nameOf)).join(' ')}`)
              .join('; '),
          }),
          'warning',
        ),
      );
    }
  }

  async function requestBulkDownload(records: StoredArtifact[], zipFilename: string) {
    const plan = await planBulkExport(await toPortableRecords(records));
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
