// Shared OSCAL file upload for the artifact list pages (catalogs, profiles, component-definitions,
// SSPs): identity-aware import with the ADR-0043 dialog, the localized outcome toast, and the
// post-import compliance warning (ADR-0040) and BSI rule findings (ADR-0061) for every import that wrote
// a record.
// Decision IDs: ADR-0043, ADR-0040, ADR-0007, ADR-0012, ADR-0061.
import { useI18n } from '@/shared/i18n';
import { useToast } from '@/shared/toast';
import { errorMessage } from '@/shared/messages';
import { readFileAsText } from '@/data/fileIo';
import { identityOutcomeToast } from '@/shared/identityMessages';
import { useImportComplianceWarning } from '@/features/shared/compliance/useCompliance';
import {
  identityWroteRecord,
  type IdentityImportResult,
  type IdentityResolver,
} from '@/data/identityImport';
import type { OscalArtifactType } from '@/models/oscalBase';
import { useAnnounceBsiFindings } from '@/features/shared/bsiRules/BsiFindingsProvider';
import { useIdentityResolver } from './useIdentityResolver';

export function useArtifactUpload(
  type: OscalArtifactType,
  importFromText: (text: string, resolve?: IdentityResolver, fileName?: string) => Promise<IdentityImportResult>,
): {
  onFileChange: (e: React.ChangeEvent<HTMLInputElement>) => Promise<void>;
  dialog: React.ReactNode;
} {
  const { t } = useI18n();
  const { showToast } = useToast();
  const warnImportCompliance = useImportComplianceWarning();
  const announceBsiFindings = useAnnounceBsiFindings();
  const { resolve, dialog } = useIdentityResolver();

  async function onFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const result = await importFromText(await readFileAsText(file), resolve, file.name);
      void announceBsiFindings(result);
      const toast = identityOutcomeToast(t, result);
      if (toast) showToast(toast.text, toast.level);
      if (identityWroteRecord(result) && result.uuid) await warnImportCompliance(type, result.uuid);
    } catch (err) {
      showToast(errorMessage(t, err), 'error');
    } finally {
      input.value = '';
    }
  }

  return { onFileChange, dialog };
}
