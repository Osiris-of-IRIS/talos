// Connect AI clients and tools: the companion, and Ollama straight from the page (ADR-0092). Decision IDs: ADR-0092, ADR-0085.
import { errorDetail } from '@/shared/messages';
import { useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { isNewerRelease } from '@/data/releaseCheck';
import { FaqHint } from '@/features/faq/FaqHint';
import { Field } from '@/shared/form/Field';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { connect, disconnect, type ConnectionProblem } from './connection';
import { askOllama, listModels, type Message } from './ollama';
import { runOperation } from './operations';
import { useAutomation } from './store';
import { detectSystem, startCommand, SYSTEM_NAME, SYSTEMS } from './system';

const FILE = 'talos-companion.mjs';

function Shared() {
  const { t } = useI18n();
  const { all, ssps } = useAutomation((s) => s.sharing);
  return (
    <p data-testid="automation-shared">
      {all ? t('auto_shared_all') : ssps.length > 0 ? t('auto_shared_some', { count: ssps.length }) : t('auto_shared_none')}{' '}
      <Link to="/settings?tab=automation&section=sharing">{t('auto_shared_change')}</Link>
    </p>
  );
}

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
  const outdated = companion !== null && isNewerRelease(__COMPANION_VERSION__, companion.version);
  const short = companion !== null && !outdated && !allSteps;
  async function onConnect() {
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
              void onConnect();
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
    </section>
  );
}

function Ollama() {
  const { t } = useI18n();
  const [models, setModels] = useState<string[]>([]);
  const [model, setModel] = useState('');
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState<Message[]>([]);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  async function find() {
    try {
      const found = await listModels();
      setModels(found);
      setModel(found[0] ?? '');
      setStatus(found.length > 0 ? '' : t('auto_ollama_no_model'));
    } catch {
      setStatus(t('auto_ollama_unreachable', { setting: `OLLAMA_ORIGINS=${window.location.origin}` }));
    }
  }
  async function ask() {
    setBusy(true);
    setStatus(t('auto_ollama_thinking'));
    try {
      const run = (name: string, args: unknown) => runOperation(name, args, `Ollama ${model}`, useAutomation.getState().sharing);
      const { history: next } = await askOllama({ model, question, history, run });
      setHistory(next);
      setQuestion('');
      setStatus('');
    } catch (error) {
      setStatus(t('auto_ollama_failed', { error: errorDetail(t, error) }));
    }
    setBusy(false);
  }
  return (
    <section>
      <h2>Ollama</h2>
      <p>{t('auto_ollama_intro')}</p>
      <Shared />
      {models.length === 0 ? (
        <button type="button" data-testid="automation-ollama-find" onClick={() => void find()}>
          {t('auto_ollama_find')}
        </button>
      ) : (
        <>
          <Field label={t('auto_ollama_model')}>
            <select value={model} onChange={(e) => setModel(e.target.value)}>
              {models.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </Field>
          <dl className="automation-talk" data-testid="automation-talk">
            {history
              .filter((m) => m.role !== 'tool' && m.content)
              .map((m, i) => (
                <div key={i}>
                  <dt>{m.role === 'user' ? t('auto_ollama_you') : model}</dt>
                  <dd>{m.content}</dd>
                </div>
              ))}
          </dl>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void ask();
            }}
          >
            <Field label={t('auto_ollama_question')} wide>
              <textarea data-testid="automation-question" rows={3} value={question} onChange={(e) => setQuestion(e.target.value)} />
            </Field>
            <button type="submit" data-testid="automation-ask" disabled={busy || !question.trim()}>
              {t('auto_ollama_ask')}
            </button>
          </form>
        </>
      )}
      <p role="status" data-testid="automation-ollama-status">
        {status}
      </p>
    </section>
  );
}

export function Connect() {
  return (
    <>
      <Companion />
      <Ollama />
    </>
  );
}
