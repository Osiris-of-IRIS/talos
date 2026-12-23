// PROTOTYPE (ADR-0092), in development builds only: connect the companion, ask Ollama, decide about proposals. Its texts are not in the
// language files on purpose; they come with the real page. Decision IDs: ADR-0092.
import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/shared/icon/Icon';
import { serveCompanion } from './companion';
import { askOllama, listModels, type Message } from './ollama';
import { runOperation } from './operations';
import { accept, reject, useProposals, type Proposal } from './proposals';

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

function Companion() {
  const [address, setAddress] = useState('http://127.0.0.1:4747');
  const [code, setCode] = useState('');
  const [state, setState] = useState('Not connected');
  const [calls, setCalls] = useState<string[]>([]);
  const connection = useRef<AbortController | null>(null);
  useEffect(() => () => connection.current?.abort(), []);
  async function connect() {
    connection.current?.abort();
    const mine = new AbortController();
    connection.current = mine;
    setState('Connecting …');
    let end = 'Not connected';
    try {
      await serveCompanion({
        address,
        code,
        signal: mine.signal,
        onConnected: () => setState('Connected'),
        onCall: (operation, outcome) => setCalls((c) => [`${new Date().toLocaleTimeString()} ${operation}: ${outcome}`, ...c].slice(0, 20)),
      });
    } catch (error) {
      if (!mine.signal.aborted) end = `Not connected: ${messageOf(error)}`;
    }
    if (connection.current === mine) setState(end);
  }
  return (
    <section>
      <h2>Claude Code, Codex, assessment tools</h2>
      <p>
        Start the companion on this computer: <code>node tools/companion/talos-companion.mjs serve --origin {window.location.origin}</code>
      </p>
      <p>
        <label>
          Address <input value={address} onChange={(e) => setAddress(e.target.value)} />
        </label>{' '}
        <label>
          Code <input data-testid="automation-code" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" />
        </label>{' '}
        <button type="button" data-testid="automation-connect" onClick={() => void connect()}>
          Connect
        </button>{' '}
        <button type="button" onClick={() => connection.current?.abort()}>
          Disconnect
        </button>
      </p>
      <p role="status" data-testid="automation-state">
        {state}
      </p>
      <ul>
        {calls.map((c, i) => (
          <li key={calls.length - i}>
            <small>{c}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Ollama() {
  const [models, setModels] = useState<string[]>([]);
  const [model, setModel] = useState('');
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState<Message[]>([]);
  const [status, setStatus] = useState('');
  const find = () =>
    listModels().then(
      (found) => {
        setModels(found);
        setModel(found[0] ?? '');
        setStatus(found.length ? '' : 'Ollama has no model yet.');
      },
      () => setStatus(`Ollama does not answer. It has to run and allow this page: OLLAMA_ORIGINS=${window.location.origin}`),
    );
  async function ask() {
    setStatus('Thinking …');
    try {
      const { history: next } = await askOllama({ model, question, history, run: (name, args) => runOperation(name, args, `ollama ${model}`), onCall: (name) => setStatus(`Uses ${name} …`) });
      setHistory(next);
      setQuestion('');
      setStatus('');
    } catch (error) {
      setStatus(messageOf(error));
    }
  }
  return (
    <section>
      <h2>Ollama</h2>
      <p>
        <button type="button" data-testid="automation-ollama-find" onClick={() => void find()}>
          Find models
        </button>{' '}
        <select aria-label="Model" value={model} onChange={(e) => setModel(e.target.value)}>
          {models.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </p>
      {history
        .filter((m) => m.role !== 'tool' && m.content)
        .map((m, i) => (
          <p key={i} style={{ whiteSpace: 'pre-wrap' }}>
            <strong>{m.role === 'user' ? 'You' : model}:</strong> {m.content}
          </p>
        ))}
      <p>
        <textarea aria-label="Question" data-testid="automation-question" rows={2} style={{ width: '100%' }} value={question} onChange={(e) => setQuestion(e.target.value)} />
        <button type="button" data-testid="automation-ask" disabled={!model || !question.trim()} onClick={() => void ask()}>
          Ask
        </button>
      </p>
      <p role="status">{status}</p>
    </section>
  );
}

/** What a program wrote is shown as plain text: no markup, no links. */
const Change = ({ p }: { p: Proposal }) =>
  p.kind === 'result' ? (
    <>
      <strong>{p.after.state}</strong> ({p.after.date}): {p.after.evidence}
    </>
  ) : (
    <>
      {p.after.status !== p.before.status && (
        <div>
          <del>{p.before.status ?? 'no status'}</del> → <strong>{p.after.status}</strong>
        </div>
      )}
      {p.after.description !== p.before.description && (
        <div style={{ whiteSpace: 'pre-wrap' }}>
          <del>{p.before.description}</del> <ins>{p.after.description}</ins>
        </div>
      )}
      <small>{p.component.title}</small>
    </>
  );

export function AutomationPage() {
  const proposals = useProposals((s) => s.proposals);
  const open = proposals.filter((p) => p.state === 'open');
  return (
    <main>
      <h1>
        <Icon name="warning" /> Automation (prototype)
      </h1>
      <p>For trying out only. Programs can read the workspace and propose changes. Nothing changes before you accept it.</p>
      <Companion />
      <Ollama />
      <section>
        <h2>Proposals: {open.length} open</h2>
        <table data-testid="automation-proposals">
          <thead>
            <tr>
              <th>Control</th>
              <th>Change</th>
              <th>Why, and from whom</th>
              <th>Decision</th>
            </tr>
          </thead>
          <tbody>
            {proposals.map((p) => (
              <tr key={p.id}>
                <td>
                  {p.control.label}
                  <br />
                  <small>{p.document.title}</small>
                </td>
                <td>
                  <Change p={p} />
                </td>
                <td>
                  {p.reason}
                  <br />
                  <small>{p.source}</small>
                </td>
                <td>
                  {p.state === 'open' ? (
                    <>
                      <button type="button" onClick={() => void accept(p.id)}>
                        Accept
                      </button>{' '}
                      <button type="button" onClick={() => reject(p.id)}>
                        Reject
                      </button>
                    </>
                  ) : (
                    p.state
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </main>
  );
}
