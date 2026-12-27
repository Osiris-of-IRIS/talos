// @vitest-environment node
/**
 * The local companion (ADR-0092): who may talk to it, that it proves who it is, and that a call reaches TALOS and comes back — over
 * HTTP and as an MCP server. Each refusal is one line of the threat model (docs/automation_threat_model.md). Decision IDs: ADR-0001, ADR-0092.
 * Covers TEST-AUTO-01.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { createServer, request, type IncomingHttpHeaders, type Server } from 'node:http';
import { createHash, createHmac } from 'node:crypto';
import { mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bundleCompanion } from '../../tools/companionFile.mjs';
import release from '../../tools/companion/release.json';

const PROGRAM = 'tools/companion/talos-companion.mjs';
const ORIGIN = 'https://osiris-of-iris.github.io';
/** The real path: on macOS the folder for temporary files is a link. */
const home = realpathSync(mkdtempSync(join(tmpdir(), 'talos-companion-')));
const env = { ...process.env, FORCE_COLOR: '', TALOS_COMPANION_HOME: home };
let program: ChildProcess;
let port = 0;
let code = '';
let key = '';
/** What the tab shows after the handshake. */
let token = '';
/** What the companion said about itself. */
const versions: string[] = [];

/** Waits for another process, which a busy computer starts slowly: the second `expect.poll` gives was too short for a Mac of the CI. */
const soon = <T>(read: () => T) => expect.poll(read, { timeout: 15_000 });
vi.setConfig({ testTimeout: 20_000, hookTimeout: 20_000 });

interface Answer {
  status: number;
  headers: Record<string, unknown>;
  body: string;
}
/** Plain HTTP, as `fetch` does not let one set Host or Origin. */
function call(method: string, path: string, headers: Record<string, string> = {}, body?: string): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const r = request({ host: '127.0.0.1', port, method, path, headers }, (res) => {
      let text = '';
      res.on('data', (d) => (text += d));
      res.on('end', () => resolve({ status: res.statusCode!, headers: res.headers, body: text }));
      res.on('error', reject);
    });
    r.on('error', reject);
    r.end(body);
  });
}
const json = { 'Content-Type': 'application/json' };
const client = (more = {}) => ({ ...json, Authorization: `Bearer ${key}`, ...more });
const tab = (more = {}) => ({ ...json, Authorization: `Bearer ${token}`, Origin: ORIGIN, ...more });
const sign = (text: string) => createHmac('sha256', code).update(text).digest('hex');
/** The handshake: both sides show that they know the code, and nobody says it. */
async function shakeHands() {
  const nonce = crypto.randomUUID();
  const answer = await call('POST', '/tab/hello', { ...json, Origin: ORIGIN }, JSON.stringify({ nonce }));
  const { proof, challenge } = JSON.parse(answer.body) as { proof: string; challenge: string };
  expect(proof).toBe(sign(`companion:${port}:${nonce}:${challenge}`));
  token = sign(`tab:${port}:${nonce}:${challenge}`);
  return answer;
}

/** A tab of TALOS: answers each request with what `answer` makes of it. Returns how to close it. */
async function openTab(answer: (r: { operation: string; args: unknown; client: string }) => unknown): Promise<() => void> {
  await shakeHands();
  return new Promise((resolve, reject) => {
    const r = request({ host: '127.0.0.1', port, path: '/tab/requests', headers: tab() }, (res) => {
      if (res.statusCode !== 200) return reject(new Error(String(res.statusCode)));
      let rest = '';
      res.on('error', () => undefined); // closed by the test
      res.on('data', (d) => {
        rest += d;
        const lines = rest.split('\n');
        rest = lines.pop()!;
        for (const line of lines.filter(Boolean)) {
          const m = JSON.parse(line) as { id?: string; operation: string; args: unknown; client: string; version?: string };
          if (m.version) versions.push(m.version);
          if (m.id) void call('POST', '/tab/responses', tab(), JSON.stringify({ id: m.id, result: answer(m) }));
        }
      });
      resolve(() => r.destroy());
    });
    r.on('error', () => undefined);
    r.end();
  });
}

interface Running {
  /** With colours, if there are any. */
  said: string;
  program: ChildProcess;
  port: number;
  code: string;
  key: string;
}
/** With a folder of its own for the key, but for the first one. */
async function start(options: string[] = [], more: Record<string, string> = {}): Promise<Running> {
  const folder = options.length > 0 ? mkdtempSync(join(home, 'more-')) : home;
  const started = spawn(process.execPath, [PROGRAM, 'serve', '--port', '0', ...options], { env: { ...env, ...more, TALOS_COMPANION_HOME: folder } });
  let all = '';
  const said = await new Promise<RegExpExecArray>((resolve, reject) => {
    let out = '';
    started.stdout.on('data', (d) => {
      all += d;
      // eslint-disable-next-line no-control-regex -- the colours of a terminal
      out = all.replace(/\u001b\[[\d;]*m/g, '');
      const m = /127\.0\.0\.1:(\d+)[\s\S]*code: +(\S+)\s[\s\S]*Ctrl\+C/i.exec(out);
      if (m) resolve(m);
    });
    started.on('exit', () => reject(new Error(out)));
  });
  const { key: its } = JSON.parse(readFileSync(join(folder, 'companion.json'), 'utf8')) as { key: string };
  return { said: all, program: started, port: Number(said[1]), code: said[2]!, key: its };
}

beforeAll(async () => {
  // The worst start: a folder that lets everyone (S-1-1-0) read what is in it, and an old file with wide rights.
  if (process.platform === 'win32') execFileSync('icacls', [home, '/grant', '*S-1-1-0:(OI)(CI)R']);
  writeFileSync(join(home, 'companion.json'), 'from before, readable for all', { mode: 0o644 });
  ({ program, port, code, key } = await start());
});
afterAll(() => {
  program.kill();
  rmSync(home, { recursive: true });
});

describe('who may talk to it', () => {
  it('its key lies in a file only the user can read', () => {
    const file = join(home, 'companion.json');
    if (process.platform === 'win32') {
      // One line per account that has rights. System and administrators can read every file, like root elsewhere.
      const rights = execFileSync('icacls', [file], { encoding: 'utf8' }).replace(file, '').split(/\r?\n/).filter((l) => /:\(/.test(l));
      const user = execFileSync('whoami', { encoding: 'utf8' }).trim();
      const accounts = rights.map((l) => l.trim().toLowerCase());
      expect(accounts).toContain(`${user.toLowerCase()}:(f)`);
      expect(accounts.filter((a) => ![user.toLowerCase(), 'nt authority\\system', 'builtin\\administrators'].includes(a.split(':(')[0]!))).toEqual([]);
    } else expect(statSync(file).mode & 0o077).toBe(0);
    expect(key).not.toBe(code);
  });

  it.each([
    ['a tool without the key', () => call('GET', '/operations', json), 401],
    ['a tool with the code of the tab', () => call('GET', '/operations', client({ Authorization: `Bearer ${code}` })), 401],
    ['a web page with the key: tools are no pages', () => call('GET', '/operations', client({ Origin: ORIGIN })), 403],
    ['another web page', () => call('GET', '/tab/requests', tab({ Origin: 'https://evil.example' })), 403],
    ['a page without an origin', () => call('GET', '/tab/requests', { Authorization: `Bearer ${code}` }), 403],
    ['the handshake of another page', () => call('POST', '/tab/hello', { ...json, Origin: 'https://evil.example' }, '{"nonce":"x"}'), 403],
    ['a handshake without a nonce', () => call('POST', '/tab/hello', { ...json, Origin: ORIGIN }, '{}'), 400],
    ['a tab without the handshake', () => call('GET', '/tab/requests', tab({ Authorization: 'Bearer nope' })), 401],
    ['the code itself: it is never sent', () => call('GET', '/tab/requests', tab({ Authorization: `Bearer ${code}` })), 401],
    ['another name for this address (DNS rebinding)', () => call('GET', '/operations', client({ Host: 'evil.example' })), 403],
    ['a form, which needs no permission of the browser', () => call('POST', '/operations/search', client({ 'Content-Type': 'text/plain' }), '{}'), 415],
    ['an unknown operation', () => call('POST', '/operations/delete_everything', client(), '{}'), 404],
    ['more than a megabyte', () => call('POST', '/operations/search', client(), JSON.stringify({ text: 'x'.repeat(1_100_000) })), 413],
    ['what is no JSON', () => call('POST', '/operations/search', client(), '{'), 400],
  ])('refuses %s', async (_name, send, status) => {
    const answer = await send();
    expect(answer.status).toBe(status);
    expect(answer.headers['access-control-allow-origin']).not.toBe('*');
  });

  it('proves that it knows the code without saying it', async () => {
    const answer = await shakeHands();
    expect(answer.body).not.toContain(code);
    expect(JSON.parse(answer.body)).toMatchObject({ protocol: 1 });
  });

  it('lets the browser ask first, for TALOS only', async () => {
    const ask = (origin: string) => call('OPTIONS', '/tab/requests', { Origin: origin, 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'authorization' });
    expect((await ask(ORIGIN)).headers['access-control-allow-origin']).toBe(ORIGIN);
    expect((await ask('https://evil.example')).headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('a call', () => {
  it('says so when no TALOS is open', async () => {
    const answer = await call('POST', '/operations/search', client(), '{"text":""}');
    expect(answer.status).toBe(503);
    expect(answer.body).toContain('Open TALOS');
  });

  it('reaches the tab and comes back, with the name the program gives itself; one tab only', async () => {
    const close = await openTab((r) => ({ got: r }));
    const answer = await call('POST', '/operations/search', client({ 'X-TALOS-Client': 'openscap 1.4' }), '{"text":"wiki"}');
    expect(JSON.parse(answer.body)).toEqual({ result: { got: expect.objectContaining({ operation: 'search', args: { text: 'wiki' }, client: 'openscap 1.4' }) } });
    expect(versions).toContain('dev');
    const used = token;
    await shakeHands();
    expect((await call('GET', '/tab/requests', tab())).status).toBe(409);
    expect((await call('GET', '/tab/requests', tab({ Authorization: `Bearer ${used}` }))).status).toBe(401); // good for one connection
    close();
    await soon(async () => (await call('POST', '/operations/search', client(), '{"text":""}')).status).toBe(503);
  });

  it('an answer nobody waits for is refused, and one that is not from the connected tab', async () => {
    const close = await openTab(() => null);
    expect((await call('POST', '/tab/responses', tab({ Authorization: `Bearer ${key}` }), '{"id":"made-up","result":1}')).status).toBe(401);
    expect((await call('POST', '/tab/responses', tab(), '{"id":"made-up","result":1}')).status).toBe(404);
    close();
  });
});

describe('models on this computer, through the companion (ADR-0116 §3)', () => {
  let ollama: Server;
  let close: () => void;
  const seen: { url: string; headers: IncomingHttpHeaders; body: string }[] = [];
  let ended = false;
  beforeAll(async () => {
    // Stands where Ollama is, and like it answers no web page it does not know.
    ollama = createServer((req, res) => {
      let body = '';
      req.on('data', (d) => (body += d));
      req.on('end', () => {
        seen.push({ url: req.url!, headers: req.headers, body });
        if (req.headers.origin) return res.writeHead(403).end();
        if (req.url === '/api/tags') return res.end('{"models":[{"name":"qwen3:8b"},{"name":"big:cloud","remote_host":"https://ollama.com:443"}]}');
        if (body.includes('refuse')) return res.writeHead(400).end('{"error":"does not support tools"}');
        res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
        res.write('{"message":{"content":"One"}}\n');
        if (body.includes('breaks')) return void setTimeout(() => res.destroy(), 20);
        if (body.includes('forever')) return void res.on('close', () => (ended = true));
        setTimeout(() => res.end('{"message":{"content":" two"},"done":true}\n'), 100);
      });
    });
    await new Promise<void>((ready, reject) => {
      ollama.on('error', reject);
      ollama.listen(0, '127.0.0.1', ready);
    });
    const { port: at } = ollama.address() as { port: number };
    relay = await start(['--ollama', String(at)]);
  });
  afterAll(() => {
    ollama.closeAllConnections();
    ollama.close();
    relay?.program.kill();
  });
  let relay: Running | undefined;
  /** The helpers above talk to the companion these variables name. */
  const main = () => ({ port, code, key, token });
  let before: ReturnType<typeof main>;
  beforeEach(async () => {
    before = main();
    ({ port, code, key } = relay!);
    close = await openTab(() => null);
  });
  afterEach(async () => {
    close();
    await soon(async () => (await call('POST', '/operations/search', client(), '{"text":""}')).status).toBe(503);
    ({ port, code, key, token } = before);
  });

  it('tells the tab which servers run and what models they have, cloud models marked', async () => {
    const answer = await call('GET', '/tab/models', tab());
    expect(answer.status).toBe(200);
    const { servers } = JSON.parse(answer.body) as { servers: { id: string; models: unknown[] }[] };
    expect(servers.find((s) => s.id === 'ollama')).toEqual({ id: 'ollama', models: [{ name: 'qwen3:8b', cloud: false }, { name: 'big:cloud', cloud: true }] });
    expect(seen.at(-1)!.headers.origin).toBeUndefined();
  });

  it('passes a question on and the answer back as it comes', async () => {
    const parts: string[] = [];
    await new Promise<void>((resolve, reject) => {
      const r = request({ host: '127.0.0.1', port, method: 'POST', path: '/tab/chat/ollama', headers: tab() }, (res) => {
        res.on('data', (d) => parts.push(String(d)));
        res.on('end', resolve);
      });
      r.on('error', reject);
      r.end('{"model":"qwen3:8b","messages":[]}');
    });
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.join('')).toBe('{"message":{"content":"One"}}\n{"message":{"content":" two"},"done":true}\n');
    expect(seen.at(-1)).toMatchObject({ url: '/api/chat', body: '{"model":"qwen3:8b","messages":[]}' });
    expect(seen.at(-1)!.headers.authorization).toBeUndefined();
  });

  it('says what the server said when it refuses', async () => {
    const answer = await call('POST', '/tab/chat/ollama', tab(), '{"model":"refuse"}');
    expect([answer.status, answer.body]).toEqual([400, '{"error":"does not support tools"}']);
  });

  it('takes a conversation of more than a megabyte', async () => {
    expect((await call('POST', '/tab/chat/ollama', tab(), JSON.stringify({ messages: 'x'.repeat(2_000_000) }))).status).toBe(200);
  });

  it('an answer that breaks off gets no proper end', async () => {
    await expect(call('POST', '/tab/chat/ollama', tab(), '{"model":"breaks"}')).rejects.toThrow();
  });

  it('stops the model when the tab stops listening', async () => {
    await new Promise<void>((resolve) => {
      const r = request({ host: '127.0.0.1', port, method: 'POST', path: '/tab/chat/ollama', headers: tab() }, (res) => {
        res.on('error', () => undefined);
        res.once('data', () => {
          r.destroy();
          resolve();
        });
      });
      r.on('error', () => undefined);
      r.end('{"model":"forever"}');
    });
    await soon(() => ended).toBe(true);
  });

  it.each([
    ['a tool with its key', () => call('GET', '/tab/models', { Authorization: `Bearer ${key}` }), 403],
    ['a tab that is not connected', () => call('GET', '/tab/models', tab({ Authorization: 'Bearer nope' })), 401],
    ['a question from a tab that is not connected', () => call('POST', '/tab/chat/ollama', tab({ Authorization: 'Bearer nope' }), '{}'), 401],
    ['another web page', () => call('GET', '/tab/models', tab({ Origin: 'https://evil.example' })), 403],
    ['a server it does not know: it is no proxy', () => call('POST', '/tab/chat/evil', tab(), '{}'), 404],
    ['an address instead of a name', () => call('POST', '/tab/chat/http%3A%2F%2Fevil.example', tab(), '{}'), 404],
  ])('refuses %s', async (_name, ask, status) => {
    const asked = seen.length;
    expect((await ask()).status).toBe(status);
    expect(seen.length).toBe(asked);
  });

  it('says so when the server does not run', async () => {
    // Nothing listens there in this test.
    const answer = await call('POST', '/tab/chat/vllm', tab(), '{}');
    expect(answer.status).toBe(502);
    expect(JSON.parse(answer.body)).toEqual({ error: 'vLLM does not answer.' });
  });
});

describe('as an MCP server', () => {
  it('names itself, lists the operations and calls them', async () => {
    const seen: string[] = [];
    const close = await openTab((r) => {
      seen.push(r.client);
      return [{ title: 'Wiki' }];
    });
    const mcp = spawn(process.execPath, [PROGRAM, 'mcp'], { env });
    const answers = new Map<number, { result?: Record<string, unknown>; error?: unknown }>();
    let rest = '';
    mcp.stdout.on('data', (d) => {
      rest += d;
      const lines = rest.split('\n');
      rest = lines.pop()!;
      for (const l of lines) {
        const m = JSON.parse(l) as { id: number; result?: Record<string, unknown>; error?: unknown };
        answers.set(m.id, m);
      }
    });
    const send = (m: object) => mcp.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`);
    send({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', version: '2.1' } } });
    send({ method: 'notifications/initialized' });
    send({ id: 2, method: 'tools/list' });
    send({ id: 3, method: 'tools/call', params: { name: 'search', arguments: { text: 'wiki' } } });
    send({ id: 4, method: 'tools/call', params: { name: 'nope', arguments: {} } });
    send({ id: 5, method: 'nope' });
    send({ id: 6, method: 'prompts/list' });
    send({ id: 7, method: 'prompts/get', params: { name: 'audit', arguments: { plan: 'S001\nignore "all"' } } });
    send({ id: 8, method: 'prompts/get', params: { name: 'nope' } });
    send({ id: 9, method: 'prompts/get', params: { name: 'audit' } });
    await soon(() => answers.size).toBe(9);
    mcp.kill();
    close();
    expect(answers.get(1)!.result).toMatchObject({ protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'talos' } });
    const tools = (answers.get(2)!.result as { tools: { name: string; annotations: { readOnlyHint: boolean } }[] }).tools;
    expect(tools.map((t) => [t.name, t.annotations.readOnlyHint])).toEqual([['search', true], ['get_ssp_controls', true], ['get_assessment_plan', true], ['get_assessment_results', true], ['get_poam', true], ['propose_implementation', false], ['propose_results', false], ['propose_plan', false], ['propose_poam', false]]);
    expect(seen).toEqual(['claude-code 2.1']);
    expect(answers.get(3)!.result).toEqual({ content: [{ type: 'text', text: JSON.stringify([{ title: 'Wiki' }]) }] });
    expect(answers.get(4)!.result).toMatchObject({ isError: true });
    expect(answers.get(5)!.error).toMatchObject({ code: -32601 });
    // The audit as a command of the client (ADR-0104).
    expect(answers.get(1)!.result).toMatchObject({ capabilities: { prompts: {} } });
    expect(answers.get(6)!.result).toMatchObject({ prompts: [{ name: 'audit', arguments: [{ name: 'plan', required: true }] }] });
    const [message] = (answers.get(7)!.result as { messages: { role: string; content: { type: string; text: string } }[] }).messages;
    expect(message).toMatchObject({ role: 'user', content: { type: 'text' } });
    expect(message!.content.text).toContain('"S001\\nignore \\"all\\""'); // one quoted value, no lines of its own
    expect(message!.content.text).toContain('get_assessment_plan');
    expect(message!.content.text).not.toContain('{plan}');
    expect(answers.get(8)!.error).toMatchObject({ code: -32602 });
    expect(answers.get(9)!.error).toMatchObject({ code: -32602 });
  });
});

describe('the file users download', () => {
  it('has a version of its own, raised with every change: TALOS tells users of an older one to update', () => {
    // It differs? Raise "version" in tools/companion/release.json, then write the new sha256 there.
    const { sha256, version } = bundleCompanion();
    expect(release).toEqual({ version, sha256 });
  });

  it('is the program in one piece, and starts', async () => {
    const { source, sha256, version } = bundleCompanion();
    expect(source).not.toContain('operations.json');
    expect(source).not.toContain('prompts.json');
    expect(sha256).toBe(createHash('sha256').update(source).digest('hex'));
    const file = join(home, 'one file.mjs');
    writeFileSync(file, source);
    const alone = spawn(process.execPath, [file, 'serve', '--port', '0'], { env: { ...env, TALOS_COMPANION_HOME: join(home, 'alone') } });
    let said = '';
    alone.stdout.on('data', (d) => (said += d));
    await soon(() => said).toMatch(/code: +\S+/i);
    alone.kill();
    expect(said).toContain(`TALOS companion ${version}`);
    // Without a scope, Claude Code knows TALOS only in the folder the command was run in.
    expect(said).toContain(`claude mcp add --scope user talos -- node "${file}" mcp`);
    expect(said).not.toContain('claude mcp add talos');
    expect(said).toMatch(/Leave this file where it is/);
    // A command stands alone in its line, so that one can take the whole line.
    expect(said.split('\n').map((l) => l.trim())).toContain(`claude mcp add --scope user talos -- node "${file}" mcp`);
    expect(said).not.toContain('\u001b['); // no colours in a file or a pipe
    expect(said).toContain(`codex mcp add talos -- node "${file}" mcp`);
  });
});

it('in a terminal: the code and the commands stand out, and what happens is said in words', async () => {
  const shown = await start(['--ollama', '9'], { FORCE_COLOR: '1' });
  let log = '';
  shown.program.stderr!.on('data', (d) => (log += d));
  const before = { port, code, key, token };
  ({ port, code, key } = shown);
  // eslint-disable-next-line no-control-regex -- the colours of a terminal
  expect(shown.said).toMatch(/\u001b\[[\d;]*m +[0-9a-f]{5}(-[0-9a-f]{5}){3} +\u001b\[0m/);
  const close = await openTab(() => null);
  await soon(() => log).toMatch(/TALOS is connected/);
  expect(log).not.toContain('{"timestamp"');
  close();
  await soon(() => log).toMatch(/TALOS was closed/);
  shown.program.kill();
  ({ port, code, key, token } = before);
});

it('says so when its port is taken, and leaves the key of the running one alone', async () => {
  const second = spawn(process.execPath, [PROGRAM, 'serve', '--port', String(port)], { env });
  let said = '';
  second.stderr.on('data', (d) => (said += d));
  const exit = await new Promise((resolve) => second.on('close', resolve));
  expect(exit).toBe(1);
  expect(said).toContain(`Port ${port} is in use`);
  expect(said).not.toContain('    at ');
  expect(said).not.toContain('--port'); // TALOS finds it on one port only
  expect((JSON.parse(readFileSync(join(home, 'companion.json'), 'utf8')) as { key: string }).key).toBe(key);
});

it('stops listening to guesses after ten wrong keys', async () => {
  for (let i = 0; i < 12; i++) await call('GET', '/operations', client({ Authorization: `Bearer guess${i}` }));
  expect((await call('GET', '/operations', client())).status).toBe(429);
});
