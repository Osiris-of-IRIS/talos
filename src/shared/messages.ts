/**
 * Words for what the layers without texts report (ADR-0095, ADR-0012): messages with a code, and errors of every kind. No page
 * shows the `message` of an error itself: that is English, for the log.
 */
import { UpstreamLoadError } from '@/data/upstreamFetch';
import { UserError, type AppMessage } from '@/models/appMessage';
import { OscalVersionError } from '@/models/oscalBase';
import type { TranslateParams } from './i18n';
import { formatUpstreamProblem } from './upstreamMessages';

export type Translate = (key: string, params?: TranslateParams) => string;

const VERSION_KEYS: Record<OscalVersionError['code'], string> = {
  'oscal-version-unsupported': 'import_error_oscal_version_unsupported',
  'oscal-version-unrecognized': 'import_error_oscal_version_unrecognized',
};

/** Names of kinds of documents, for one or several types separated by commas. */
const typeNames = (t: Translate, types: string | number | undefined) =>
  String(types ?? '')
    .split(',')
    .map((type) => t(`document_type_${type}`))
    .join(', ');

export function messageText(t: Translate, { code, params }: AppMessage): string {
  if (code !== 'oscal-type-wrong') return t(`message_${code}`, params);
  return t(`message_${code}`, { expected: typeNames(t, params.expected), got: typeNames(t, params.got) });
}

function known(t: Translate, error: unknown): string | undefined {
  if (error instanceof UserError) return messageText(t, error);
  if (error instanceof OscalVersionError) return t(VERSION_KEYS[error.code], error.params);
  if (error instanceof UpstreamLoadError) return formatUpstreamProblem(t, error.problem, false);
  return undefined;
}

const raw = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** For a text that already says what failed: `t('…_failed', { error: errorDetail(t, e) })`. */
export const errorDetail = (t: Translate, error: unknown): string => known(t, error) ?? raw(error);

/** A whole sentence for any error. */
export const errorMessage = (t: Translate, error: unknown): string => known(t, error) ?? t('error_unexpected', { detail: raw(error) });
