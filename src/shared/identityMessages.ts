/**
 * Localized wording for ADR-0043 identity outcomes (ADR-0012). The data layer returns a structured
 * `IdentityImportResult`; upload and library adopt both render it here.
 */
import type { IdentityImportResult, IdentityOutcome } from '@/data/identityImport';
import type { ToastLevel } from './toast';
import type { TranslateParams } from './i18n';

type T = (key: string, params?: TranslateParams) => string;

const TOASTS: Partial<Record<IdentityOutcome, { key: string; level: ToastLevel }>> = {
  'already-loaded': { key: 'identity_toast_already_loaded', level: 'info' },
  updated: { key: 'identity_toast_updated', level: 'success' },
  'kept-both': { key: 'identity_toast_kept_both', level: 'success' },
  conflict: { key: 'identity_toast_conflict', level: 'warning' },
  cancelled: { key: 'identity_toast_cancelled', level: 'info' },
};

/** Toast for an import outcome, or null for `new` (each entry point has its own "added" feedback). */
export function identityOutcomeToast(
  t: T,
  result: IdentityImportResult,
): { text: string; level: ToastLevel } | null {
  const toast = TOASTS[result.outcome];
  if (!toast) return null;
  return {
    text: t(toast.key, {
      title: result.incoming.title || result.existing?.title || '',
      version: result.incoming.version || t('identity_unknown'),
    }),
    level: toast.level,
  };
}
