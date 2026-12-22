// Adopt a BSI library entry and report the outcome — shared by the library browser and the
// "update from the library" button on detail pages (ADR-0046). Same toasts as before: load errors,
// upstream warnings, the ADR-0007 version warning, ADR-0043 identity outcomes, the ADR-0040
// post-import compliance check, the ADR-0061 BSI rule findings. Render `dialog` (the ADR-0043 identity dialog).
// Decision IDs: ADR-0005, ADR-0007, ADR-0039, ADR-0040, ADR-0043, ADR-0046, ADR-0061, ADR-0012.
import { useCallback } from 'react';
import type { LibraryManifestEntry } from '@/data/libraryLoader';
import { useLibraryStore } from './store';
import { useI18n } from '@/shared/i18n';
import { useToast } from '@/shared/toast';
import { formatUpstreamProblem } from '@/shared/upstreamMessages';
import { formatImportWarnings, importErrorMessage } from '@/shared/importMessages';
import { identityOutcomeToast } from '@/shared/identityMessages';
import { useIdentityResolver } from '@/features/shared/identity/useIdentityResolver';
import { useAnnounceBsiFindings } from '@/features/shared/bsiRules/BsiFindingsProvider';
import type { IdentityImportResult } from '@/data/identityImport';
import { useImportComplianceWarning } from '@/features/shared/compliance/useCompliance';

export function useLibraryAdopt(): {
  /** Resolves with the import's result, or null when the entry could not be loaded. */
  adoptEntry: (entry: LibraryManifestEntry) => Promise<IdentityImportResult | null>;
  dialog: React.ReactNode;
  busy: boolean;
} {
  const { t } = useI18n();
  const { showToast } = useToast();
  const warnImportCompliance = useImportComplianceWarning();
  const announceBsiFindings = useAnnounceBsiFindings();
  const { resolve, dialog } = useIdentityResolver();
  const adopt = useLibraryStore((s) => s.adopt);
  const busy = useLibraryStore((s) => s.busyPath !== null);

  const adoptEntry = useCallback(
    async (entry: LibraryManifestEntry) => {
      await adopt(entry, resolve);
      const { error, errorCause, warning, warningProblem, versionWarnings, adoptedTitle, adoptedRef, identityResult } =
        useLibraryStore.getState();
      if (error) {
        showToast(importErrorMessage(t, errorCause ?? new Error(error)), 'error');
        return null;
      }
      if (identityResult) void announceBsiFindings(identityResult);
      if (warningProblem) showToast(formatUpstreamProblem(t, warningProblem, true), 'warning');
      else if (warning) showToast(warning, 'warning');
      // ADR-0007: same version policy and wording as a file upload.
      if (versionWarnings.length > 0) showToast(formatImportWarnings(t, versionWarnings), 'warning');
      if (adoptedTitle) showToast(t('library_adopted_status', { title: adoptedTitle }), 'success');
      const identityToast = identityResult && identityOutcomeToast(t, identityResult);
      if (identityToast) showToast(identityToast.text, identityToast.level);
      // Upstream content that fails the OSCAL schema (e.g. BSI Lieferkettensicherheit) is adopted and
      // flagged, never rejected (ADR-0040).
      if (adoptedRef) await warnImportCompliance(adoptedRef.type, adoptedRef.uuid);
      return identityResult;
    },
    [adopt, announceBsiFindings, resolve, showToast, t, warnImportCompliance],
  );

  return { adoptEntry, dialog, busy };
}
