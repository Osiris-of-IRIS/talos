// The status of an action, what was decided about its risk, and where that stands with the management (ADR-0103).
// Decision IDs: ADR-0059, ADR-0101, ADR-0103.
import { Link } from 'react-router-dom';
import type { PoamRow } from '@/data/poamRows';
import { ACCEPTED, CLOSED, REQUESTED } from '@/data/poamState';
import type { RiskCase } from '@/data/riskApproval';
import { useI18n } from '@/shared/i18n';
import type { Decision } from './DecisionDialog';
import { POAM_STATUSES, statusKey } from './poamStatus';
import './actions.css';

interface Props {
  row: PoamRow;
  name: string;
  risk?: RiskCase;
  risksPath?: string;
  /** Only in the editor. */
  onStatus?: (status: string) => void;
  onDecide: (decision: Decision) => void;
}

export function PoamStatusCell({ row, name, risk, risksPath, onStatus, onDecide }: Props) {
  const { t } = useI18n();
  // Asking the management for a SOLLTE needs the analysis; elsewhere it is a status like any other.
  const isDecision = (status: string): status is Decision => status === CLOSED || status === ACCEPTED || (status === REQUESTED && risk !== undefined);
  return (
    <>
      {onStatus ? (
        <select
          aria-label={t('poam_status_aria', { control: name })}
          value={row.status}
          onChange={(e) => (isDecision(e.target.value) ? onDecide(e.target.value) : onStatus(e.target.value))}
          data-testid="poam-status"
        >
          {POAM_STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(statusKey(s))}
            </option>
          ))}
        </select>
      ) : (
        <span className={`ar-state poam-status--${row.status}`} data-testid="poam-status-view">
          {t(statusKey(row.status))}
        </span>
      )}
      {row.acceptance && (
        <small data-testid="poam-acceptance" className="poam-acceptance">
          {t(row.state === 'accepted' ? 'risk_accepted_until' : 'risk_accepted_ended', { day: row.acceptance.until, person: row.acceptance.by, reason: row.acceptance.reason })}{' '}
          {onStatus && (
            <button type="button" onClick={() => onDecide(ACCEPTED)} data-testid="poam-accept-again">
              {t('risk_accept_again')}
            </button>
          )}
        </small>
      )}
      {risk && risk.step !== 'inform' && risksPath && (
        <small data-testid="poam-risk-step" data-step={risk.step} className="poam-acceptance">
          {risk.kind && <>{t(`risks_kind_${risk.kind}`)} · </>}
          <Link to={risksPath}>{t(`risks_step_${risk.step}`)}</Link>
        </small>
      )}
    </>
  );
}
