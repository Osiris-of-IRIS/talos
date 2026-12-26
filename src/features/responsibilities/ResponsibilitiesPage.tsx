// Who is responsible for what (ADR-0099 §6), the people behind the roles, telling them and reading their answers (ADR-0100).
// Decision IDs: ADR-0099, ADR-0100, ADR-0079.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { readFileAsText } from '@/data/fileIo';
import { gapsOf, loadWorkspace, practicesOf, readDuties, rolesInUse, type Duty, type Gap, type Workspace } from '@/data/responsibilityOverview';
import { ControlRef } from '@/features/shared/ControlRef';
import { DOCUMENT_ICON, documentPath } from '@/features/shared/documentPath';
import { useRoleNames } from '@/features/shared/responsible/useRoles';
import { StackableTable, StackCell, StackRow } from '@/features/shared/StackableTable';
import { FileField } from '@/shared/form/FileField';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { errorDetail } from '@/shared/messages';
import { StatusLabel } from '@/shared/StatusLabel';
import { Tabs } from '@/shared/Tabs';
import { proposeAnswers, readExchange } from './exchange';
import { People } from './People';
import '@/shared/skipOffscreen.css';
import './responsibilities.css';

function AnswerFile() {
  const { t } = useI18n();
  const [outcome, setOutcome] = useState<{ ok: boolean; text: string } | null>(null);
  async function onFile(file: File | null) {
    if (!file) return;
    setOutcome(null);
    try {
      const { proposed, unknown } = await proposeAnswers(readExchange(await readFileAsText(file)));
      setOutcome({ ok: proposed > 0, text: [t(proposed === 0 ? 'answer_nothing' : 'answer_proposed', { count: proposed }), unknown > 0 && t('answer_unknown', { count: unknown })].filter(Boolean).join(' ') });
    } catch (error) {
      setOutcome({ ok: false, text: errorDetail(t, error) });
    }
  }
  return (
    <>
      <FileField label={t('answer_load')} accept=".json,application/json" file={null} onFile={(f) => void onFile(f)} dataTestId="answer-file" />
      {outcome && (
        <p role={outcome.ok ? 'status' : 'alert'} data-testid="answer-outcome">
          <Icon name={outcome.ok ? 'confirm' : 'warning'} /> {outcome.text} {outcome.ok && <Link to="/settings?tab=automation&section=proposals">{t('auto_file_see')}</Link>}
        </p>
      )}
    </>
  );
}

function DocumentLink({ document }: { document: Duty['document'] }) {
  return (
    <Link to={documentPath(document.type, document.uuid)}>
      <Icon name={DOCUMENT_ICON[document.type]} /> {document.title}
    </Link>
  );
}

function Practices({ workspace, duties }: { workspace: Workspace; duties: Duty[] }) {
  const { t } = useI18n();
  const { directory, nameOf } = useRoleNames();
  const practices = useMemo(() => practicesOf(workspace, duties), [workspace, duties]);
  if (practices.length === 0) return <p data-testid="practices-none">{t('resp_practices_none')}</p>;
  const has = (duty: Duty) => (duty.people.length > 0 ? duty.people.map((p) => p.name) : directory.people.filter((p) => p.roleIds.includes(duty.roleId)).map((p) => p.name));
  return (
    <StackableTable testId="practices-table" compact="named" columns={[t('resp_col_practice'), t('resp_heading'), t('resp_col_further'), t('resp_col_missing')]}>
      {practices.map(({ key, title, asksLead, lead, further, missing }) => (
        <StackRow key={key} data-testid="practice-row" data-practice={key}>
          <StackCell label={t('resp_col_practice')}>
            <strong>{key}</strong> {title !== key && title}
          </StackCell>
          <StackCell label={t('resp_heading')}>
            {lead.length === 0 ? asksLead ? <Nobody /> : '—' : [...new Map(lead.map((d) => [d.roleId, d])).values()].map((d) => <div key={d.roleId}>{[d.roleTitle ?? nameOf(d.roleId), has(d).join(', ')].filter(Boolean).join(': ')}</div>)}
          </StackCell>
          <StackCell label={t('resp_col_further')}>{further}</StackCell>
          <StackCell label={t('resp_col_missing')}>
            {missing.length === 0
              ? '—'
              : missing.map((c) => (
                  <div key={c.id}>
                    <ControlRef reference={c.id} control={c} lookedUp />
                  </div>
                ))}
          </StackCell>
        </StackRow>
      ))}
    </StackableTable>
  );
}

function Nobody() {
  const { t } = useI18n();
  return (
    <span className="resp-nobody">
      <Icon name="warning" /> {t('resp_nobody')}
    </span>
  );
}

function Roles({ duties }: { duties: Duty[] }) {
  const { t } = useI18n();
  const { directory, nameOf } = useRoleNames();
  const roles = rolesInUse(duties, directory);
  if (roles.length === 0) return <p>{t('resp_roles_none')}</p>;
  return (
    <>
      {roles.map(({ id, title, people }) => {
        const own = duties.filter((d) => d.roleId === id);
        return (
          <details key={id} data-testid="role-use" data-role-id={id}>
            <summary>
              <strong>{title ?? nameOf(id)}</strong> ({own.length}) · {people.length > 0 ? people.join(', ') : <Nobody />}
            </summary>
            <ul className="icon-list">
              {own.map((d) => (
                <li key={d.id} className="skip-offscreen">
                  {d.title} <DocumentLink document={d.document} /> {d.status && <StatusLabel status={d.status} />}
                  {d.due && <small> · {t('resp_due', { date: d.due })}</small>}
                  {d.people.length > 0 && <small> · {d.people.map((p) => p.name).join(', ')}</small>}
                </li>
              ))}
            </ul>
          </details>
        );
      })}
    </>
  );
}

function Gaps({ gaps }: { gaps: Gap[] }) {
  const { t } = useI18n();
  if (gaps.length === 0)
    return (
      <p data-testid="gaps-none">
        <Icon name="confirm" /> {t('resp_gaps_none')}
      </p>
    );
  return (
    <ul className="icon-list" data-testid="gaps">
      {gaps.map((g, i) => (
        <li key={i} data-testid="gap" data-kind={g.kind}>
          <Icon name="warning" /> {g.document && <DocumentLink document={g.document} />} {g.document && '— '}
          {t(`resp_gap_${g.kind}`, { count: g.count, role: g.name ?? '' })}
        </li>
      ))}
    </ul>
  );
}

export function ResponsibilitiesPage() {
  const { t } = useI18n();
  const { directory } = useRoleNames();
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [error, setError] = useState<unknown>(null);
  const load = useCallback(() => loadWorkspace().then(setWorkspace, setError), []);
  useEffect(() => void load(), [load]);
  const duties = useMemo(() => (workspace ? readDuties(workspace) : []), [workspace]);
  const gaps = useMemo(() => (workspace ? gapsOf(workspace, duties, directory) : []), [workspace, duties, directory]);
  return (
    <main data-testid="responsibilities-page">
      <p>
        <Link to="/">← {t('app_title')}</Link>
      </p>
      <h1>
        <Icon name="role" /> {t('landing_feature_responsibilities')}
      </h1>
      <p>{t('resp_page_intro')}</p>
      {error !== null && <p role="alert">{errorDetail(t, error)}</p>}
      {!workspace ? (
        error === null && <p>{t('common_loading')}</p>
      ) : (
        <Tabs
          ariaLabel={t('landing_feature_responsibilities')}
          tabs={[
            { id: 'practices', label: t('resp_tab_practices'), render: () => <Practices workspace={workspace} duties={duties} /> },
            { id: 'roles', label: t('md_roles_heading'), render: () => <Roles duties={duties} /> },
            { id: 'gaps', label: t('resp_tab_gaps'), count: gaps.length, render: () => <Gaps gaps={gaps} /> },
            {
              id: 'people',
              label: t('resp_tab_people'),
              count: directory.people.length,
              render: () => (
                <>
                  <People duties={duties} />
                  <h2>{t('answer_heading')}</h2>
                  <AnswerFile />
                </>
              ),
            },
          ]}
        />
      )}
    </main>
  );
}
