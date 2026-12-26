// The risks of a POA&M (ADR-0103): what waits for the management, what still needs a risk analysis or a classification, the MUSS nobody can
// approve, and what is approved. Every change is saved at once, into the POA&M as it is stored then. Decision IDs: ADR-0103, ADR-0101, ADR-0016.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ACCEPTED, REQUESTED, riskOf, poamItemKey } from '@/data/poamState';
import { withPoamRowPatch } from '@/data/poamRows';
import { analysisOf, type NonFulfilment, type RiskCase } from '@/data/riskApproval';
import { ControlSelectionChecklist } from '@/features/profiles/ControlSelectionChecklist';
import { ArtifactNotFound } from '@/features/shared/artifactPage/ArtifactPage';
import type { Control } from '@/models/control';
import { getReadableHeadline, getReadableId } from '@/models/readableId';
import { Icon } from '@/shared/icon/Icon';
import { useI18n } from '@/shared/i18n';
import { MarkupView } from '@/shared/MarkupView';
import { errorMessage } from '@/shared/messages';
import { Modal } from '@/shared/Modal';
import { useToast } from '@/shared/toast';
import { AnalysisForm, ApproveForm, ClassifyForm, SendBackForm, type RiskChange } from './RiskDialogs';
import { changePoam, loadRisks, type PoamRisks } from './risks';
import '@/shared/skipOffscreen.css';
import './actions.css';

type Dialog = { form: 'classify'; keys: string[]; kind: NonFulfilment } | { form: 'analyse'; keys: [string] } | { form: 'approve' | 'return'; keys: string[]; kind: NonFulfilment };

function toggled(set: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(set);
  if (!next.delete(id)) next.add(id);
  return next;
}

function Section({ id, count, intro, children }: { id: string; count: number; intro?: boolean; children: ReactNode }) {
  const { t } = useI18n();
  if (count === 0) return null;
  return (
    <section data-testid={`risks-${id}`}>
      <h2>{t(`risks_${id}_heading`, { count })}</h2>
      {intro && <p>{t(`risks_${id}_intro`)}</p>}
      {children}
    </section>
  );
}

/** Only a web address becomes a link: it can come from a document somebody else wrote. */
function Proof({ href }: { href: string }) {
  const { t } = useI18n();
  if (!href) return <><Icon name="warning" /> {t('risks_no_proof')}</>;
  return /^https?:\/\//i.test(href) ? <a href={href} target="_blank" rel="noopener noreferrer">{t('risks_proof')}</a> : <>{t('risks_proof')}: {href}</>;
}

/** What the analysis says, for who has to decide. */
function AnalysisView({ risks, item }: { risks: PoamRisks; item: RiskCase }) {
  const { t } = useI18n();
  const poam = risks.poam.artifact;
  const found = poam.poamItems.find((it, i) => poamItemKey(it, i) === item.key);
  const analysis = found && analysisOf(poam, riskOf(poam, found));
  if (!analysis) return null;
  const rows: [label: string, value: ReactNode][] = [
    [t('risks_analysis_description'), analysis.description],
    [t('risks_analysis_threats'), analysis.threats.join(', ') || '—'],
    [t('risks_analysis_likelihood'), t(`risk_likelihood_${analysis.likelihood}`)],
    [t('risks_analysis_impact'), t(`risk_impact_${analysis.impact}`)],
    [t('risks_analysis_treatment'), analysis.treatment ? t(`risk_treatment_${analysis.treatment}`) : '—'],
    [t('risks_analysis_measures'), analysis.measures || '—'],
    [t('risks_analysis_owner'), analysis.by || '—'],
  ];
  return (
    <div data-testid="risk-analysis">
      <p>
        <strong>{t('risks_analysis_level', { level: t(`risk_level_${analysis.level}`) })}</strong>
      </p>
      <dl className="risk-facts">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function RisksPage() {
  const { uuid = '' } = useParams();
  const { t } = useI18n();
  const { showToast } = useToast();
  const [risks, setRisks] = useState<PoamRisks | null | undefined>(undefined);
  const [failed, setFailed] = useState<unknown>(null);
  /** Keys: what is not yet met and to approve. */
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  /** Control ids: what to classify. */
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [dialog, setDialog] = useState<Dialog | null>(null);

  const load = useCallback(async () => setRisks(await loadRisks(uuid)), [uuid]);
  useEffect(() => {
    let active = true;
    loadRisks(uuid).then(
      (loaded) => active && setRisks(loaded),
      (error: unknown) => active && setFailed(error),
    );
    return () => {
      active = false;
    };
  }, [uuid]);

  const unclassified = useMemo(
    () => new Map<string, Control>((risks?.cases ?? []).filter((c) => c.step === 'classify' && !c.kind).map((c) => [c.controlId, risks!.controlOf(c.controlId)!])),
    [risks],
  );

  if (failed) return <main><p role="alert">{errorMessage(t, failed)}</p></main>;
  if (risks === undefined) return <main aria-busy="true"><p>{t('common_loading')}</p></main>;
  if (risks === null) return <ArtifactNotFound listPath="/poams" listLabel={t('landing_feature_poams')} message={t('poam_not_found')} testId="poam-not-found" />;

  const { cases, controlOf, poam, ssp } = risks;
  const of = (step: RiskCase['step'], kind?: NonFulfilment) => cases.filter((c) => c.step === step && (!kind || c.kind === kind));
  const [temporary, permanent, analyseNext, inform, approved] = [of('decide', 'temporary'), of('decide', 'permanent'), of('analyse'), of('inform'), of('approved')];
  const again = of('classify').filter((c) => c.kind);
  const classifyCount = unclassified.size + again.length;
  const waitingChosen = temporary.filter((c) => chosen.has(c.key)).map((c) => c.key);
  const openKeys = cases.filter((c) => c.step === 'classify' && open.has(c.controlId)).map((c) => c.key);
  const riskFor = (key: string) => {
    const item = poam.artifact.poamItems.find((it, i) => poamItemKey(it, i) === key);
    return item && riskOf(poam.artifact, item);
  };

  async function save({ change, note, count }: RiskChange) {
    try {
      await changePoam(uuid, change, note);
      showToast(t('risks_saved', { count }), 'success');
      setChosen(new Set());
      setOpen(new Set());
      setDialog(null);
      await load();
    } catch (error) {
      showToast(errorMessage(t, error), 'error');
    }
  }

  const nameOf = (c: RiskCase) => getReadableHeadline(controlOf(c.controlId)!);
  const act = (c: RiskCase, label: string, next: Dialog, testId: string) => (
    <button type="button" aria-label={t('risks_for', { action: t(label), control: getReadableId(controlOf(c.controlId)!) })} onClick={() => setDialog(next)} data-testid={testId}>
      {t(label)}
    </button>
  );
  const analyseButton = (c: RiskCase) => act(c, 'risks_analyse_button', { form: 'analyse', keys: [c.key] }, 'risk-analyse');
  const changeButtons = (c: RiskCase) => (['temporary', 'permanent'] as const).filter((k) => k !== c.kind || c.step === 'classify').map((k) => (
    <span key={k}>{act(c, `risks_to_${k}`, { form: 'classify', keys: [c.key], kind: k }, `risk-to-${k}`)} </span>
  ));

  const row = (c: RiskCase, extra: ReactNode, select?: boolean) => (
    <li key={c.key} data-testid="risk-case" data-step={c.step} data-control-id={c.controlId} className="skip-offscreen">
      {select ? (
        <label>
          <input type="checkbox" checked={chosen.has(c.key)} onChange={() => setChosen((s) => toggled(s, c.key))} />
          <strong>{nameOf(c)}</strong>
        </label>
      ) : (
        <strong>{nameOf(c)}</strong>
      )}
      <small>
        {' '}
        {[c.kind && t(`risks_kind_${c.kind}`), c.kind !== 'permanent' && (c.due ? t('risks_due', { day: c.due }) : t('risks_no_due'))].filter(Boolean).join(' · ')}
      </small>
      {c.reason && <div><MarkupView value={c.reason} label={t('risks_reason')} /></div>}
      {c.returned && <p role="note"><Icon name="warning" /> {t('risks_returned', { person: c.returned.by, reason: c.returned.reason })}</p>}
      {c.withoutManagement && <p role="note"><Icon name="warning" /> {t('risks_without_management', { person: c.withoutManagement.by, day: c.withoutManagement.until })}</p>}
      <div className="risk-more">{extra}</div>
    </li>
  );

  return (
    <main data-testid="risks-page">
      <p>
        <Link to={`/poams/${uuid}?tab=items`}>← {poam.artifact.metadata.title}</Link>
      </p>
      <h1><Icon name="poam" /> {t('risks_heading')}</h1>
      <p>{t('risks_intro')}</p>
      <p role="note"><Icon name="tip" /> {t('risks_no_login')}</p>
      {risks.unknown > 0 && (
        <p className="artifact-warning" data-testid="risks-unknown">
          <Icon name="warning" /> {t('risks_unknown', { count: risks.unknown })} <Link to="/library">{t('risk_accept_load')}</Link>
        </p>
      )}
      {ssp && risks.withoutAction > 0 && (
        <p data-testid="risks-without-action">
          {t('risks_without_action', { count: risks.withoutAction })} <Link to={`/ssps/${ssp.uuid}/actions`}>{t('actions_heading')}</Link>
        </p>
      )}
      {cases.length === 0 && <p data-testid="risks-none">✓ {t('risks_none')}</p>}

      <Section id="decide_temporary" count={temporary.length} intro>
        <p>
          <label>
            <input
              type="checkbox"
              checked={waitingChosen.length === temporary.length}
              onChange={(e) => setChosen(new Set(e.target.checked ? temporary.map((c) => c.key) : []))}
              data-testid="risks-select-all"
            />{' '}
            {t('risks_select_all')}
          </label>
        </p>
        <ul className="action-list">{temporary.map((c) => row(c, changeButtons(c), true))}</ul>
        <p>
          <button type="button" disabled={waitingChosen.length === 0} onClick={() => setDialog({ form: 'approve', keys: waitingChosen, kind: 'temporary' })} data-testid="risks-approve">
            {t('risks_approve_selected', { count: waitingChosen.length })}
          </button>{' '}
          <button type="button" disabled={waitingChosen.length === 0} onClick={() => setDialog({ form: 'return', keys: waitingChosen, kind: 'temporary' })} data-testid="risks-return">
            {t('risks_return_selected', { count: waitingChosen.length })}
          </button>
        </p>
      </Section>

      <Section id="decide_permanent" count={permanent.length} intro>
        <ul className="action-list">
          {permanent.map((c) =>
            row(
              c,
              <>
                <AnalysisView risks={risks} item={c} />
                {act(c, 'risks_approve_button', { form: 'approve', keys: [c.key], kind: 'permanent' }, 'risk-approve')}{' '}
                {act(c, 'risks_return_button', { form: 'return', keys: [c.key], kind: 'permanent' }, 'risk-return')} {analyseButton(c)} {changeButtons(c)}
              </>,
            ),
          )}
        </ul>
      </Section>

      <Section id="analyse" count={analyseNext.length} intro>
        <ul className="action-list">{analyseNext.map((c) => row(c, <>{analyseButton(c)} {changeButtons(c)}</>))}</ul>
      </Section>

      <Section id="classify" count={classifyCount} intro>
        {again.length > 0 && (
          <ul className="action-list">
            {again.map((c) => row(c, <>{!c.returned && c.due && <p>{t('risks_due_passed', { day: c.due })}</p>}{changeButtons(c)}</>))}
          </ul>
        )}
        {unclassified.size > 0 && (
          <>
            <ControlSelectionChecklist controlsById={unclassified} offerWithdrawn selectedIds={open} onChange={setOpen} dataTestId="risks-unclassified" />
            <p>
              {(['temporary', 'permanent'] as const).map((kind) => (
                <span key={kind}>
                  <button type="button" disabled={openKeys.length === 0} onClick={() => setDialog({ form: 'classify', keys: openKeys, kind })} data-testid={`risks-${kind}`}>
                    {t(`risks_${kind}_button`, { count: openKeys.length })}
                  </button>{' '}
                </span>
              ))}
            </p>
          </>
        )}
      </Section>

      <Section id="inform" count={inform.length} intro>
        <ul className="action-list">
          {inform.map((c) => {
            const status = riskFor(c.key)?.status;
            return row(
              c,
              c.voided && (
                <p role="alert">
                  <Icon name="warning" /> {t('risks_voided')}{' '}
                  {(status === ACCEPTED || status === REQUESTED) && (
                    <button type="button" onClick={() => void save({ change: (p) => withPoamRowPatch(p, c.key, { status: 'open' }), note: 'Risks: 1 open again, as the control is a MUSS', count: 1 })} data-testid="risk-reopen">
                      {t('risks_reopen')}
                    </button>
                  )}
                </p>
              ),
            );
          })}
        </ul>
      </Section>

      <Section id="approved" count={approved.length}>
        <ul className="action-list">
          {approved.map((c) =>
            row(
              c,
              <>
                <p data-testid="risk-approval">
                  ✓ {t('risks_approved_by', { person: c.approval!.by, day: c.approval!.until })} ·{' '}
                  <Proof href={c.approval!.href} />
                </p>
                {c.approval!.note && <div><MarkupView value={c.approval!.note} label={t('risks_approval_note')} /></div>}
                {c.samePerson && <p role="note"><Icon name="warning" /> {t('risks_same_person')}</p>}
                {c.kind === 'permanent' && <AnalysisView risks={risks} item={c} />}
                {c.kind === 'permanent' && analyseButton(c)} {changeButtons(c)}
              </>,
            ),
          )}
        </ul>
      </Section>
      {dialog && <RiskDialog dialog={dialog} risks={risks} onDone={(change) => void save(change)} onCancel={() => setDialog(null)} />}
    </main>
  );
}

function RiskDialog({ dialog, risks, onDone, onCancel }: { dialog: Dialog; risks: PoamRisks; onDone: (change: RiskChange) => void; onCancel: () => void }) {
  const { t } = useI18n();
  const { poam, cases, controlOf } = risks;
  const first = cases.find((c) => c.key === dialog.keys[0]);
  const control = first && controlOf(first.controlId);
  const form = { keys: dialog.keys, onDone, onCancel };
  if (!first || !control) return null;
  if (dialog.form === 'classify')
    return (
      <Modal open onClose={onCancel} title={t(`risks_kind_${dialog.kind}`)}>
        <ClassifyForm {...form} kind={dialog.kind} {...(dialog.keys.length === 1 ? { reason: first.reason, due: first.due } : {})} />
      </Modal>
    );
  if (dialog.form === 'analyse') {
    const item = poam.artifact.poamItems.find((it, i) => poamItemKey(it, i) === first.key)!;
    const risk = riskOf(poam.artifact, item);
    return (
      <Modal open onClose={onCancel} title={t('risks_analysis_title', { control: getReadableId(control) })}>
        <AnalysisForm {...form} control={control} known={analysisOf(poam.artifact, risk)} measures={risk?.remediations?.[0]?.description ?? ''} />
      </Modal>
    );
  }
  return (
    <Modal open onClose={onCancel} title={t(dialog.form === 'approve' ? 'risks_approval_title' : 'risks_return_title')}>
      {dialog.form === 'approve' ? <ApproveForm {...form} kind={dialog.kind} controlOf={controlOf} /> : <SendBackForm {...form} controlOf={controlOf} />}
    </Modal>
  );
}
