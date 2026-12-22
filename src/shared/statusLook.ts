// Word, symbol and colour of each implementation status, the same wherever one is shown. Existing tokens (ADR-0034): a
// status that says nothing is a gap and as loud as an error. Decision IDs: ADR-0078, ADR-0034, ADR-0010, ADR-0011.
import type { ControlStatus } from '@/models/implementationStatus';

export interface StatusLook {
  labelKey: string;
  symbol: string;
  color: string;
}

export const STATUS_LOOK: Record<ControlStatus, StatusLook> = {
  implemented: { labelKey: 'implementation_status_implemented', symbol: '✓', color: 'var(--color-ok)' },
  partial: { labelKey: 'implementation_status_partial', symbol: '½', color: 'var(--color-warning)' },
  alternative: { labelKey: 'implementation_status_alternative', symbol: '⇄', color: 'var(--color-impl-muted)' },
  planned: { labelKey: 'implementation_status_planned', symbol: '○', color: 'var(--color-accent-bronze)' },
  'not-applicable': { labelKey: 'implementation_status_not-applicable', symbol: '–', color: 'var(--color-text-muted)' },
  unspecified: { labelKey: 'dashboard_status_unspecified', symbol: '?', color: 'var(--color-error)' },
};
