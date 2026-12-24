// Locale keys of the coverage levels and target statuses. Decision IDs: ADR-0073, ADR-0012.
import type { CoverageLevel, TargetStatus } from './mappingCoverage';

export const levelKey = (level: CoverageLevel) =>
  level === 'not-applicable' ? 'implementation_status_not-applicable' : `coverage_${level}`;

export const targetStatusKey = (status: TargetStatus) =>
  status === 'unspecified'
    ? 'dashboard_status_unspecified'
    : status === 'not-in-ssp' || status === 'gone' || status === 'failed'
      ? `coverage_${status}`
      : `implementation_status_${status}`;
