/**
 * Localized wording for OSCAL import warnings (ADR-0007 version policy, ADR-0012 i18n). The data
 * layer reports structured codes (`ImportWarning`; errors: `messages.ts`); every UI surface renders
 * them here, so an upload and a library adoption read the same in both languages.
 */
import type { ImportWarning } from '@/models/oscalBase';
import type { TranslateParams } from './i18n';

type T = (key: string, params?: TranslateParams) => string;

const WARNING_KEYS: Record<ImportWarning['code'], string> = {
  'oscal-version-missing': 'import_warning_oscal_version_missing',
  'oscal-version-other': 'import_warning_oscal_version_other',
  'oscal-version-unknown': 'import_warning_oscal_version_unknown',
};

/** One warning, in the UI language. */
export function formatImportWarning(t: T, warning: ImportWarning): string {
  return t(WARNING_KEYS[warning.code], warning.params);
}

/** Several warnings as one toast text (empty string when there are none). */
export function formatImportWarnings(t: T, warnings: readonly ImportWarning[]): string {
  return warnings.map((w) => formatImportWarning(t, w)).join(' ');
}
