// Connect AI clients and tools: the companion, and models on this computer straight from the page. Programs are let in
// only after a confirmation. Decision IDs: ADR-0092, ADR-0105, ADR-0116, ADR-0085.
import { useId, useState, type ReactNode } from 'react';
import { FaqHint } from '@/features/faq/FaqHint';
import { Field } from '@/shared/form/Field';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { connect, disconnect, type ConnectionProblem } from './connection';
import { ChatConnection } from './chat/ChatConnection';
import { CloudConsent } from './chat/CloudConsent';
import { isConfirmed, useChat } from './chat/store';
import { Shared } from './Shared';
import { isOutdated, useAutomation } from './store';
import { detectSystem, startCommand, SYSTEM_NAME, SYSTEMS } from './system';

const FILE = 'talos-companion.mjs';

/** One line of the state: done or not, in words and as a mark. */
function State({ id, done, children }: { id: string; done: boolean; children: ReactNode }) {
  return (
    <li data-testid={`companion-${id}`} data-done={done}>
      {done ? <Icon name="confirm" /> : <span aria-hidden="true">○</span>} {children}
    </li>
  );
}

function Download() {
  const { t } = useI18n();
  return (
    <>
      <a href={`${import.meta.env.BASE_URL}${FILE}`} download={FILE} data-testid="automation-download">
        <Icon name="download" /> {FILE}
      </a>
      <br />
      <FaqHint about="companion-safe" />
      <details>
        <summary>{t('auto_checksum')}</summary>
        <code className="automation-checksum">{__COMPANION_SHA256__}</code>
      </details>
    </>
  );
}

/** From the download to the code. `short`: it is there already and only has to be started. */
function Steps({ short }: { short: boolean }) {
  const { t } = useI18n();
  const hint = useId();
  const [detected] = useState(() => detectSystem(navigator));
  const [system, setSystem] = useState(detected);
  return (
    <>
      {!detected && <p data-testid="automation-no-computer">{t('auto_system_unknown')}</p>}
      <fieldset aria-describedby={hint}>
        <legend>{t('auto_system')}</legend>
        {SYSTEMS.map((s) => (
          <label key={s} className="automation-system">
            <input type="radio" name="automation-system" checked={system === s} onChange={() => setSystem(s)} /> {SYSTEM_NAME[s]}
          </label>
        ))}
        <br />
        <small id={hint}>{t('auto_system_hint')}</small>
      </fieldset>
      <ol>
        {!short && (
          <>
            <li>
              {t('auto_step_node')}{' '}
              <a href="https://nodejs.org/" target="_blank" rel="noopener noreferrer">
                nodejs.org
              </a>
            </li>
            <li>
              {t('auto_step_download')} <Download />
            </li>
          </>
        )}
        <li>
          {t(system === 'windows' ? 'auto_step_start_windows' : 'auto_step_start')} <code data-testid="automation-start">{startCommand(system, FILE)}</code>
        </li>
        {!short && <li>{t('auto_step_add')}</li>}
        <li>{t('auto_step_code')}</li>
      </ol>
    </>
  );
}

function Companion() {
  const { t, language } = useI18n();
  const connected = useAutomation((s) => s.connected);
  const companion = useAutomation((s) => s.companion);
  const [allSteps, setAllSteps] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ConnectionProblem | null>(null);
  /** For the dialog: before connecting, or later to let programs in. */
  const [asking, setAsking] = useState<'connect' | 'programs' | null>(null);
  const programs = useChat((s) => s.confirmed.has('programs'));
  const outdated = isOutdated(companion);
  const short = companion !== null && !outdated && !allSteps;
  async function onConnect() {
    setAsking(null);
    setBusy(true);
    setProblem(null);
    const result = await connect(code);
    setProblem(result);
    if (!result) setCode('');
    setBusy(false);
  }
  return (
    <section>
      <h2>{t('auto_companion_heading')}</h2>
      <p>{t('auto_companion_intro')}</p>
      <ul className="automation-state" role="status">
        <State id="installed" done={companion !== null}>
          {companion ? t('auto_installed', { date: new Date(companion.seen).toLocaleDateString(language) }) : t('auto_not_installed')}
        </State>
        <State id="connected" done={connected}>
          {t(connected ? 'auto_connected' : 'auto_not_connected')}
        </State>
        {connected && (
          <State id="programs" done={programs}>
            {t(programs ? 'auto_programs_allowed' : 'auto_programs_not_allowed')}
          </State>
        )}
        {companion && (
          <State id="current" done={!outdated}>
            {outdated ? t('auto_outdated', { version: companion.version, latest: __COMPANION_VERSION__ }) : t('auto_current', { version: companion.version })}
          </State>
        )}
      </ul>
      <p role="note" className="automation-note">
        <Icon name="warning" /> {t('auto_cloud_warning')}
      </p>
      <Shared />
      {outdated && <p>{t('auto_update')}</p>}
      {connected ? (
        <>
          {outdated && <Download />}
          <p>
            {!programs && (
              <>
                <button type="button" data-testid="automation-allow-programs" onClick={() => setAsking('programs')}>
                  {t('auto_allow_programs')}
                </button>{' '}
              </>
            )}
            <button type="button" data-testid="automation-disconnect" onClick={disconnect}>
              {t('auto_disconnect')}
            </button>
          </p>
        </>
      ) : (
        <>
          <Steps short={short} />
          {short && (
            <p>
              <button type="button" data-testid="automation-all-steps" onClick={() => setAllSteps(true)}>
                {t('auto_all_steps')}
              </button>
            </p>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (isConfirmed('programs')) void onConnect();
              else setAsking('connect');
            }}
          >
            <Field label={t('auto_code')} hint={t('auto_code_hint')}>
              <input data-testid="automation-code" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" spellCheck={false} />
            </Field>
            <button type="submit" data-testid="automation-connect" disabled={busy || !code.trim()}>
              {t('auto_connect')}
            </button>
          </form>
          {problem && (
            <p role="alert" data-testid="automation-problem">
              <Icon name="warning" /> {t(`auto_problem_${problem}`)}
            </p>
          )}
        </>
      )}
      {asking && (
        <CloudConsent about="programs" onYes={() => (asking === 'connect' ? void onConnect() : setAsking(null))} onNo={() => setAsking(null)}>
          {asking === 'connect' && (
            <button type="button" data-testid="consent-local" onClick={() => void onConnect()}>
              {t('chat_consent_local_only')}
            </button>
          )}
        </CloudConsent>
      )}
    </section>
  );
}

export function Connect() {
  return (
    <>
      <Companion />
      <ChatConnection />
    </>
  );
}
