// The one mark for a control that no longer asks anything of the system: withdrawn by its publisher,
// or no longer a requirement of the SSP's baseline. Pair it with the `is-not-required` class, which
// greys the surroundings. Decision IDs: ADR-0055, ADR-0011, ADR-0012.
import { useI18n } from '@/shared/i18n';
import './requirementState.css';

export function RequirementStateBadge({ state }: { state: 'removed' | 'withdrawn' }) {
  const { t } = useI18n();
  return (
    <span className="requirement-state-badge" data-testid="requirement-state-badge" title={t(`requirement_state_${state}_hint`)}>
      <span aria-hidden="true">⊘</span> {t(`requirement_state_${state}`)}
    </span>
  );
}
