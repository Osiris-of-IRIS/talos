// The state of an SSP above its tabs: a small ring, the four figures of the dashboard and where they lead, and key facts.
// Decision IDs: ADR-0078, ADR-0076.
import { Link } from 'react-router-dom';
import { ringNumbers } from '@/features/dashboard/ringNumbers';
import { RiskNotice } from '@/features/poams/RiskNotice';
import { formatVersionDate } from '@/models/publishedVersion';
import { useI18n } from '@/shared/i18n';
import { RingFigures } from '@/shared/ring/RingFigures';
import { StateRing } from '@/shared/ring/StateRing';
import { Icon } from '@/shared/icon/Icon';
import type { SspState } from './useSspState';
import './sspState.css';

/** The document if there is one, the list of this SSP's documents if there are several. */
const placeOf = (list: string, uuids: readonly string[], ssp: string) =>
  uuids.length === 0 ? undefined : uuids.length === 1 ? `${list}/${uuids[0]}` : `${list}?ssp=${ssp}`;

function Baseline({ baseline }: { baseline: SspState['baseline'] }) {
  const { t } = useI18n();
  if (baseline.status === 'workspace') return <Link to={`/profiles/${baseline.profile.uuid}`}>{baseline.profile.artifact.metadata.title}</Link>;
  const text = t(baseline.status === 'external' ? 'ssp_state_baseline_external' : 'ssp_state_baseline_open');
  return (
    <Link to="?tab=import-profile">
      {baseline.status !== 'external' && <Icon name="warning" />} 
      {text}
    </Link>
  );
}

/** `state`: null while it is loaded. */
export function SspStatePanel({ state }: { state: SspState | null }) {
  const { t, language } = useI18n();
  const posture = state?.posture ?? null;
  const places: Record<string, string | undefined> = state
    ? {
        implemented: '?tab=control-implementation',
        assessed: placeOf('/assessment-results', state.documents.results, state.posture.uuid),
        open: state.posture.open > 0 ? placeOf('/poams', state.documents.poams, state.posture.uuid) : undefined,
        overdue: state.posture.overdue > 0 ? placeOf('/poams', state.documents.poams, state.posture.uuid) : undefined,
      }
    : {};
  return (
    <section className="ssp-state-frame" aria-label={t('ssp_state_heading')} aria-busy={!state} data-testid="ssp-state">
      <div className="ssp-state">
        <StateRing state={posture} />
        <RingFigures numbers={ringNumbers(posture, t).map((n) => ({ ...n, to: places[n.id] }))} />
        <div className="ssp-state-facts">
          <dl>
            <dt>{t('ssp_state_baseline')}</dt>
            <dd data-testid="ssp-fact-baseline">{state ? <Baseline baseline={state.baseline} /> : '…'}</dd>
            <dt>{t('ssp_state_last_assessed')}</dt>
            <dd data-testid="ssp-fact-assessed">
              {!state ? '…' : state.lastAssessed ? formatVersionDate(state.lastAssessed, language) : t('ssp_state_never')}
            </dd>
            <dt>{t('ssp_groups_heading')}</dt>
            <dd data-testid="ssp-fact-groups">{state ? state.groups.join(', ') || '—' : '…'}</dd>
          </dl>
          {state && state.additional.total > 0 && (
            <p data-testid="ssp-fact-additional">
              <small>{t('ssp_additional', { part: state.additional.implemented, total: state.additional.total })}</small>
            </p>
          )}
          {state && state.missing.length > 0 && (
            <p className="ssp-state-alarm">
              <Icon name="warning" /> <Link to="?tab=control-implementation">{t('ssp_missing_controls', { count: state.missing.length })}</Link>
            </p>
          )}
          {state?.risks.map(({ poam, cases }) => <RiskNotice key={poam} poam={poam} cases={cases} />)}
          {posture && posture.unplanned > 0 && <p className="ssp-state-alarm">✗ {t('ring_unplanned')}</p>}
        </div>
      </div>
    </section>
  );
}
