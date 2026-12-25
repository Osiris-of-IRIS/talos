// What to change in the actions of a system (ADR-0101): after its audits, and for gaps nobody has audited. Everything can be deselected
// before it is written. Decision IDs: ADR-0101, ADR-0040, ADR-0016.
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { ActionChange, Gap } from '@/data/poamUpkeep';
import { ControlSelectionChecklist } from '@/features/profiles/ControlSelectionChecklist';
import { ArtifactNotFound } from '@/features/shared/artifactPage/ArtifactPage';
import type { Control } from '@/models/control';
import { getReadableHeadline } from '@/models/readableId';
import { MarkupView } from '@/shared/MarkupView';
import { StatusLabel } from '@/shared/StatusLabel';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { errorMessage } from '@/shared/messages';
import { useToast } from '@/shared/toast';
import { applyActions, loadActions, type SystemActions } from './actions';
import './actions.css';

const KINDS = ['close', 'reopen', 'add'] as const;

function toggled(set: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(set);
  if (!next.delete(id)) next.add(id);
  return next;
}

export function ActionsPage() {
  const { uuid = '' } = useParams();
  const { t } = useI18n();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [actions, setActions] = useState<SystemActions | null | undefined>(undefined);
  const [changes, setChanges] = useState<ReadonlySet<string>>(new Set());
  const [gaps, setGaps] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<unknown>(null);

  useEffect(() => {
    let active = true;
    loadActions(uuid).then(
      (loaded) => {
        if (!active) return;
        setActions(loaded);
        setChanges(new Set(loaded?.changes.map((c) => c.id)));
        setGaps(new Set(loaded?.gaps.filter((g) => g.suggested).map((g) => g.controlId)));
      },
      (error: unknown) => active && setFailed(error),
    );
    return () => {
      active = false;
    };
  }, [uuid]);

  const controlOf = (id: string): Control | undefined => actions?.requirements.resolve(id).control;
  const offered = useMemo(
    () => new Map((actions?.gaps ?? []).filter((g) => !g.suggested).map((g) => [g.controlId, actions!.requirements.resolve(g.controlId).control ?? { id: g.controlId, title: g.title }])),
    [actions],
  );

  if (failed) return <main><p role="alert">{errorMessage(t, failed)}</p></main>;
  if (actions === undefined) return <main aria-busy="true"><p>{t('common_loading')}</p></main>;
  if (actions === null) return <ArtifactNotFound listPath="/ssps" listLabel={t('landing_feature_ssps')} message={t('ssp_not_found')} testId="ssp-not-found" />;

  const nameOf = ({ controlId, title }: Pick<ActionChange | Gap, 'controlId' | 'title'>) => {
    const control = controlOf(controlId);
    return control ? getReadableHeadline(control) : title;
  };
  const suggested = actions.gaps.filter((g) => g.suggested);
  const count = changes.size + gaps.size;

  async function apply() {
    setSaving(true);
    try {
      const written = await applyActions(uuid, { changes, gaps });
      showToast(t(written.length > 0 ? 'actions_done' : 'actions_nothing_written', { count }), written.length > 0 ? 'success' : 'warning');
      navigate(written.length === 1 ? `/poams/${written[0]}?tab=items` : `/poams?ssp=${uuid}`);
    } catch (error) {
      showToast(errorMessage(t, error), 'error');
      setSaving(false);
    }
  }

  return (
    <main data-testid="actions-page">
      <p>
        <Link to={`/ssps/${uuid}`}>← {actions.ssp.artifact.metadata.title}</Link>
      </p>
      <h1><Icon name="poam" /> {t('actions_heading')}</h1>
      <p>{t(actions.poams.length > 0 ? 'actions_intro' : 'actions_intro_first')}</p>
      {actions.blocked.length > 0 && (
        <p className="artifact-warning" data-testid="actions-blocked">
          <Icon name="warning" /> {t('actions_blocked')}{' '}
          {actions.blocked.map((r, i) => (
            <span key={r.uuid}>
              {i > 0 && ', '}
              <Link to={`/assessment-results/${r.uuid}`}>{r.artifact.metadata.title}</Link>
            </span>
          ))}
        </p>
      )}
      {actions.changes.length + actions.gaps.length === 0 && <p data-testid="actions-none">✓ {t('actions_none')}</p>}
      {KINDS.map((kind) => {
        const own = actions.changes.filter((c) => c.kind === kind);
        return own.length === 0 ? null : (
          <section key={kind}>
            <h2>{t(`actions_${kind}_heading`, { count: own.length })}</h2>
            <p>{t(`actions_${kind}_intro`)}</p>
            <ul className="action-list">
              {own.map((c) => (
                <li key={c.id} data-testid="action-change" data-kind={kind} data-control-id={c.controlId}>
                  <label>
                    <input type="checkbox" checked={changes.has(c.id)} onChange={() => setChanges((s) => toggled(s, c.id))} />
                    <strong>{nameOf(c)}</strong>
                  </label>
                  <small>
                    {c.day} · <Link to={`/assessment-results/${c.results.uuid}`}>{c.results.title}</Link>
                  </small>
                  <MarkupView value={c.found.finding.description} label={t('ar_col_evidence')} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {suggested.length > 0 && (
        <section>
          <h2>{t('actions_gaps_heading', { count: suggested.length })}</h2>
          <p>{t('actions_gaps_intro')}</p>
          <ul className="action-list">
            {suggested.map((g) => (
              <li key={g.controlId} data-testid="action-gap" data-control-id={g.controlId}>
                <label>
                  <input type="checkbox" checked={gaps.has(g.controlId)} onChange={() => setGaps((s) => toggled(s, g.controlId))} />
                  <strong>{nameOf(g)}</strong>
                  {g.status === 'missing' ? <small>{t('actions_gap_missing')}</small> : <StatusLabel status={g.status} />}
                </label>
                {g.description && <MarkupView value={g.description} label={t('common_description')} />}
              </li>
            ))}
          </ul>
        </section>
      )}
      {offered.size > 0 && (
        <details data-testid="actions-unanswered">
          <summary>{t('actions_unanswered', { count: offered.size })}</summary>
          <p>{t('actions_unanswered_intro')}</p>
          <ControlSelectionChecklist
            controlsById={offered}
            offerWithdrawn
            selectedIds={new Set([...gaps].filter((id) => offered.has(id)))}
            onChange={(next) => setGaps((s) => new Set([...[...s].filter((id) => !offered.has(id)), ...next]))}
          />
        </details>
      )}
      <p>
        <button type="button" data-testid="actions-apply" disabled={saving || count === 0} onClick={() => void apply()}>
          <Icon name="save" /> {t('actions_apply', { count })}
        </button>
      </p>
    </main>
  );
}
