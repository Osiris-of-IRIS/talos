// What programs proposed, by call, and the user's decision (ADR-0092). A change of an SSP is accepted one by one; only the results of a
// tool, and what a person filled in, all at once. What a program wrote is plain text here: no markup, no links. Decision IDs: ADR-0092, ADR-0104, ADR-0079, ADR-0109.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMethodLabel } from '@/features/shared/assessment/useMethodLabel';
import { documentPath } from '@/features/shared/documentPath';
import { StackableTable, StackCell, StackRow } from '@/features/shared/StackableTable';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { StatusLabel } from '@/shared/StatusLabel';
import { accept } from './accept';
import { Preview, Requirement } from './ProposalDetails';
import { reject, useAutomation, type Proposal } from './store';

const PAGE: Record<Proposal['kind'], (p: Proposal) => string> = {
  implementation: () => '/ssps',
  result: () => '/assessment-plans',
  responsibility: (p) => (p.kind === 'responsibility' ? documentPath(p.type, '').replace(/\/$/, '') : ''),
  document: (p) => (p.kind === 'document' && p.type === 'assessmentPlan' ? '/ssps' : '/assessment-results'),
};

const OUTCOME = { satisfied: 'common_satisfied', 'not-satisfied': 'common_not_satisfied', 'not-checked': 'ar_not_checked' } as const;

function Change({ p }: { p: Proposal }) {
  const { t } = useI18n();
  const methodLabel = useMethodLabel();
  if (p.kind === 'document') return <>{t(p.type === 'assessmentPlan' ? 'auto_new_plan' : 'auto_new_poam', { title: p.title, count: p.size })}</>;
  if (p.kind === 'responsibility')
    return (
      <span className="automation-text">
        {t(`answer_change_${p.decision}`, { person: p.person.name, role: p.role.title, other: [p.other?.name, p.other?.email && `<${p.other.email}>`].filter(Boolean).join(' ') })}
      </span>
    );
  if (p.kind === 'result')
    return (
      <>
        <strong data-testid="automation-outcome">{t(OUTCOME[p.after.state])}</strong> <small>{p.after.date}</small>
        <div className="automation-text">{p.after.evidence}</div>
        {p.planned && (
          <small data-testid="automation-methods">{t('auto_methods', { planned: p.planned.map(methodLabel).join(', '), used: (p.after.methods?.length ? p.after.methods : ['UNKNOWN']).map(methodLabel).join(', ') })}</small>
        )}
      </>
    );
  return (
    <>
      {p.after.status !== p.before.status && (
        <div>
          <StatusLabel status={p.before.status} /> → <StatusLabel status={p.after.status} />
        </div>
      )}
      {p.after.description !== p.before.description && (
        <div className="automation-text">
          {p.before.description && <del>{p.before.description}</del>} <ins>{p.after.description}</ins>
        </div>
      )}
      {p.after.remarks !== p.before.remarks && (
        <div className="automation-text">
          <small>{t('bc_status_remarks_label')}:</small> {p.before.remarks && <del>{p.before.remarks}</del>} <ins>{p.after.remarks}</ins>
        </div>
      )}
      <small>{p.component.title}</small>
      {p.conflict && (
        <div role="note" data-testid="automation-conflict">
          <small>
            <Icon name="warning" /> {t('excel_conflict')}
          </small>
        </div>
      )}
    </>
  );
}

function Call({ proposals }: { proposals: Proposal[] }) {
  const { t, language } = useI18n();
  const [busy, setBusy] = useState(false);
  const [first] = proposals as [Proposal];
  const waiting = proposals.filter((p) => p.state === 'open');
  const open = waiting.map((p) => p.id);
  // Those of a tool, and of a file somebody filled in unless TALOS has another text by now; what a program wants to change is looked at one by one.
  const together = waiting.filter((p) => p.kind === 'result' || (p.kind === 'implementation' && p.fromFile && !p.conflict)).map((p) => p.id);
  const decide = async (action: (ids: readonly string[]) => Promise<void>, ids: readonly string[]) => {
    setBusy(true);
    await action(ids);
    setBusy(false);
  };
  return (
    <section data-testid="automation-call">
      <h2>
        <Link to={`${PAGE[first.kind](first)}/${first.document.uuid}`}>{first.document.title}</Link>
      </h2>
      <p className="automation-text">
        {first.reason}
        <br />
        <small>
          {first.source} · {new Date(first.created).toLocaleString(language)}
        </small>
      </p>
      {open.length > 1 && (
        <p className="button-row">
          {together.length > 0 && (
            <button type="button" disabled={busy} data-testid="automation-accept-all" onClick={() => void decide(accept, together)}>
              <Icon name="confirm" /> {t(together.length < open.length ? 'auto_accept_rest' : 'auto_accept_all', { count: together.length })}
            </button>
          )}
          <button type="button" disabled={busy} data-testid="automation-reject-all" onClick={() => void decide(reject, open)}>
            <Icon name="close" /> {t('auto_reject_all', { count: open.length })}
          </button>
        </p>
      )}
      <StackableTable testId="automation-proposals" columns={[t('auto_col_what'), t('auto_col_change'), t('auto_col_decision')]}>
        {proposals.map((p) => (
          <StackRow key={p.id} data-testid="automation-proposal" data-state={p.state}>
            <StackCell label={t('auto_col_what')}>
              {p.kind === 'document' ? (
                t(p.type === 'assessmentPlan' ? 'auto_kind_plan' : 'auto_kind_poam')
              ) : p.kind === 'responsibility' ? (
                p.title
              ) : (
                <>
                  {p.control.label}
                  <Requirement proposal={p} />
                </>
              )}
            </StackCell>
            <StackCell label={t('auto_col_change')}>
              <Change p={p} />
              {p.kind === 'document' && p.state === 'open' && <Preview proposal={p} />}
            </StackCell>
            <StackCell label={t('auto_col_decision')}>
              {p.state === 'open' ? (
                <span className="button-row">
                  <button type="button" disabled={busy} data-testid="automation-accept" onClick={() => void decide(accept, [p.id])}>
                    <Icon name="confirm" /> {t('auto_accept')}
                  </button>
                  <button type="button" disabled={busy} data-testid="automation-reject" onClick={() => void decide(reject, [p.id])}>
                    <Icon name="close" /> {t('auto_reject')}
                  </button>
                </span>
              ) : (
                t(`auto_state_${p.state}`)
              )}
            </StackCell>
          </StackRow>
        ))}
      </StackableTable>
    </section>
  );
}

export function Proposals() {
  const { t } = useI18n();
  const proposals = useAutomation((s) => s.proposals);
  const calls = new Map<string, Proposal[]>();
  for (const p of proposals) calls.set(p.run, [...(calls.get(p.run) ?? []), p]);
  const isOpen = (call: Proposal[]) => call.some((p) => p.state === 'open');
  const newest = [...calls.values()].reverse();
  return (
    <>
      <p data-testid="automation-intro">{t('auto_proposals_intro')}</p>
      {!newest.some(isOpen) && <p data-testid="automation-none">{t('auto_proposals_none')}</p>}
      {newest.filter(isOpen).map((call) => (
        <Call key={call[0]!.run} proposals={call} />
      ))}
      {newest.some((c) => !isOpen(c)) && (
        <details data-testid="automation-decided">
          <summary>{t('auto_proposals_decided')}</summary>
          {newest
            .filter((c) => !isOpen(c))
            .map((call) => (
              <Call key={call[0]!.run} proposals={call} />
            ))}
        </details>
      )}
    </>
  );
}
