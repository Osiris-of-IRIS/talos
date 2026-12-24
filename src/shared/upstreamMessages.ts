/**
 * Localized, actionable wording for BSI upstream failures (ADR-0039, ADR-0012). Loaders raise or
 * return a structured `UpstreamProblem`; every UI surface formats it here so a moved file reads the
 * same everywhere: what failed, why (moved upstream vs. unreachable), the URL, and what helps.
 */
import type { UpstreamProblem } from '@/data/upstreamFetch';
import type { TranslateParams } from './i18n';

type T = (key: string, params?: TranslateParams) => string;

function resourceLabel(t: T, problem: UpstreamProblem): string {
  switch (problem.resource) {
    case 'library-artifact':
      return t('upstream_resource_library', { title: problem.title ?? '' });
    case 'target-object-categories':
      return t('upstream_resource_target_object_categories');
    case 'threat-catalog':
      return t('upstream_resource_threat_catalog');
    case 'bsi-rules':
      return t('upstream_resource_bsi_rules');
    case 'bsi-taxonomy':
      return t('upstream_resource_bsi_taxonomy');
  }
}

/** Message for a problem: `servedFromCache` picks the warning (stale copy shown) wording. */
export function formatUpstreamProblem(
  t: T,
  problem: UpstreamProblem,
  servedFromCache: boolean,
): string {
  const params = {
    resource: resourceLabel(t, problem),
    url: problem.url,
    status: problem.status ?? '',
    detail: problem.detail,
    cachedAt: problem.cachedAt ?? '',
  };
  const moved = problem.status === 404 || problem.status === 410;
  if (servedFromCache) {
    return t(
      moved ? 'upstream_warning_cached_moved' : 'upstream_warning_cached_unreachable',
      params,
    );
  }
  return t(moved ? 'upstream_error_moved' : 'upstream_error_unreachable', params);
}

/** Toast text for a loader result that fell back to cache. */
export const upstreamWarningMessage = (t: T, loaded: { problem?: UpstreamProblem }): string | undefined =>
  loaded.problem && formatUpstreamProblem(t, loaded.problem, true);
