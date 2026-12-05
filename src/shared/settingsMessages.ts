/**
 * Localized wording for user-settings problems (ADR-0041, ADR-0012): the settings model reports
 * structured problems (code + dotted path + params); the settings page renders them here as
 * "<field>: <reason>" — never English text from the data layer.
 */
import type { SettingsProblem } from '@/models/userSettings';
import type { TranslateParams } from './i18n';

type T = (key: string, params?: TranslateParams) => string;

/** "Default creator › UUID" for `creator.uuid`; unknown paths fall back to the raw key path. */
export function settingsFieldLabel(t: T, path: string): string {
  const key = `settings_field_${path.replace(/\./g, '_')}`;
  const label = t(key);
  return label === key ? path : label;
}

export function formatSettingsProblem(t: T, problem: SettingsProblem): string {
  const reason = t(`settings_problem_${problem.code.replace(/-/g, '_')}`, problem.params);
  return problem.path ? `${settingsFieldLabel(t, problem.path)}: ${reason}` : reason;
}
