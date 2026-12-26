/**
 * E2E: the real companion and a real page (ADR-0092): download it, connect, a tool reads what is shared and proposes, the user accepts,
 * and the document says where the change came from. Also Ollama, answered by the test.
 * An AI client works through an assessment plan (ADR-0104).
 * Decision IDs: ADR-0001, ADR-0092, ADR-0104. Covers TEST-AUTO-E2E-01, TEST-AUDIT-E2E-01.
 */
import { expect, test, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { useEnglishUi } from './i18nHelpers';

// One after the other: TALOS looks for the companion on one port.
test.describe.configure({ mode: 'default' });

async function openExample(page: Page) {
  await page.route(/raw\.githubusercontent\.com/, (r) => r.abort());
  await page.goto('/#/assets');
  await page.getByTestId('assets-load-example').click();
  await expect(page.getByTestId('toast').filter({ hasText: /97 / })).toBeVisible();
}

test('a tool proposes through the companion', async ({ page, baseURL }) => {
  await openExample(page);
  await useEnglishUi(page);
  await page.goto('/#/settings?tab=automation&section=connect');
  const home = mkdtempSync(join(tmpdir(), 'talos-e2e-'));
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('automation-download').click()]);
  const file = join(home, download.suggestedFilename());
  await download.saveAs(file);
  const env = { ...process.env, TALOS_COMPANION_HOME: home };
  const companion = spawn(process.execPath, [file, 'serve', '--origin', new URL(baseURL!).origin], { env });
  try {
    let said = '';
    companion.stdout.on('data', (d) => (said += d));
    await expect.poll(() => said).toMatch(/Code: \S+/);

    await page.getByTestId('automation-code').fill('wrong');
    await page.getByTestId('automation-connect').click();
    await expect(page.getByTestId('automation-problem')).toContainText('code is wrong');
    await page.getByTestId('automation-code').fill(/Code: (\S+)/.exec(said)![1]!);
    await page.getByTestId('automation-connect').click();
    await expect(page.getByTestId('companion-connected')).toHaveAttribute('data-done', 'true');
    await expect(page.getByTestId('companion-current')).toHaveAttribute('data-done', 'true');

    const { key, port } = JSON.parse(readFileSync(join(home, 'companion.json'), 'utf8')) as { key: string; port: number };
    const tool = async (operation: string, args: object) => {
      const headers = { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'X-TALOS-Client': 'e2e tool' };
      return (await fetch(`http://127.0.0.1:${port}/operations/${operation}`, { method: 'POST', headers, body: JSON.stringify(args) })).json();
    };
    expect(await tool('search', { text: '' })).toEqual({ result: [] });
    await page.getByTestId('tab-sharing').click();
    await page.getByLabel('Domänen-Controller', { exact: true }).check();
    // The connection stays while the user works elsewhere.
    await page.getByRole('link', { name: 'Management Dashboard' }).first().click();
    await expect(page.getByTestId('automation-status')).toHaveAttribute('data-connected', 'true');
    const { result } = (await tool('get_ssp_controls', { ssp: 'S001', status: 'planned' })) as { result: { controls: { id: string }[] } };
    expect(await tool('propose_implementation', { ssp: 'S001', reason: 'Read the group policy', changes: [{ control: result.controls[0]!.id, status: 'implemented' }] })).toMatchObject({ result: { proposed: 1 } });

    await page.getByTestId('automation-status').click();
    const requires = page.getByTestId('automation-requires');
    await requires.locator('summary').focus();
    await page.keyboard.press('Enter');
    await expect(requires).toContainText(/does not know this control|MUSS|SOLLTE/);
    await page.getByTestId('automation-accept').click();
    await expect(page.getByTestId('automation-none')).toBeVisible();
    await page.getByTestId('automation-decided').locator('summary').first().click();
    await page.getByTestId('automation-call').getByRole('link', { name: 'Domänen-Controller' }).click();
    await expect(page.getByTestId('ssp-detail')).toBeVisible();
    await page.getByTestId('tab-metadata').click();
    await expect(page.getByTestId('metadata-revisions')).toContainText('proposed by e2e tool: Read the group policy');
  } finally {
    companion.kill();
    rmSync(home, { recursive: true });
  }
  await expect(page.getByTestId('automation-status')).toHaveCount(0);
  // It was here, so it is installed, but not connected any more.
  await page.goto('/#/settings?tab=automation&section=connect');
  await expect(page.getByTestId('companion-installed')).toHaveAttribute('data-done', 'true');
  await expect(page.getByTestId('companion-connected')).toHaveAttribute('data-done', 'false');
});

test('an AI client audits a system by its plan', async ({ page, baseURL }) => {
  await openExample(page);
  await useEnglishUi(page);
  const home = mkdtempSync(join(tmpdir(), 'talos-e2e-'));
  const file = join(home, 'talos-companion.mjs');
  writeFileSync(file, await (await page.request.get('talos-companion.mjs')).body());
  const env = { ...process.env, TALOS_COMPANION_HOME: home };
  const companion = spawn(process.execPath, [file, 'serve', '--origin', new URL(baseURL!).origin], { env });
  let client: ChildProcess | undefined;
  try {
    let said = '';
    companion.stdout.on('data', (d) => (said += d));
    await expect.poll(() => said).toMatch(/Code: \S+/);
    await page.goto('/#/settings?tab=automation&section=connect');
    await page.getByTestId('automation-code').fill(/Code: (\S+)/.exec(said)![1]!);
    await page.getByTestId('automation-connect').click();
    await expect(page.getByTestId('companion-connected')).toHaveAttribute('data-done', 'true');
    await page.getByTestId('tab-sharing').click();
    await page.getByLabel('Domänen-Controller', { exact: true }).check();

    await page.getByRole('link', { name: 'Assessment plans' }).first().click();
    await page.getByTestId('ap-item').filter({ hasText: 'Domänen-Controller' }).getByRole('link').first().click();
    await page.getByTestId('artifact-more-toggle').click();
    await page.getByTestId('audit-open').click();
    await expect(page.getByTestId('audit-instructions')).toBeVisible();
    await expect(page.getByTestId('audit-not-connected')).toHaveCount(0);
    await expect(page.getByTestId('audit-not-shared')).toHaveCount(0);
    const plan = (await page.getByTestId('audit-command').innerText()).split(' ')[1]!;
    await page.setViewportSize({ width: 360, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.setViewportSize({ width: 1280, height: 720 });

    // The client, as Claude Code starts it.
    client = spawn(process.execPath, [file, 'mcp'], { env });
    const answers = new Map<number, { result: Record<string, unknown> }>();
    createInterface({ input: client.stdout! }).on('line', (l) => {
      const m = JSON.parse(l) as { id: number; result: Record<string, unknown> };
      answers.set(m.id, m);
    });
    let id = 0;
    const ask = async (method: string, params: object) => {
      const n = ++id;
      client!.stdin!.write(`${JSON.stringify({ jsonrpc: '2.0', id: n, method, params })}\n`);
      await expect.poll(() => answers.has(n)).toBe(true);
      return answers.get(n)!.result;
    };
    const call = async (name: string, args: object) => JSON.parse(((await ask('tools/call', { name, arguments: args })).content as { text: string }[])[0]!.text) as Record<string, never>;
    await ask('initialize', { protocolVersion: '2025-06-18', clientInfo: { name: 'claude-code', version: '9' } });
    expect(JSON.stringify(await ask('prompts/get', { name: 'audit', arguments: { plan } }))).toContain(plan);
    type Read = { open: number; controls: { id: string }[] };
    const first = (await call('get_assessment_plan', { plan, open: true, limit: 1 })) as unknown as Read;
    const report = { control: first.controls[0]!.id, state: 'satisfied', evidence: 'gpresult: policy 7 is set', method: 'TEST' };
    const { assessment } = (await call('propose_results', { plan, tool: 'Claude Code 9', results: [report] })) as unknown as { assessment: string };
    const second = (await call('get_assessment_plan', { plan, open: true, limit: 1 })) as unknown as Read;
    expect(second.open).toBe(first.open - 1);
    await call('propose_results', { plan, tool: 'Claude Code 9', assessment, results: [{ control: second.controls[0]!.id, state: 'not-checked', evidence: 'No access to the backup server' }] });

    await page.getByTestId('modal-close').click();
    await page.getByTestId('automation-status').click();
    await expect(page.getByTestId('automation-call')).toHaveCount(1);
    await expect(page.getByTestId('automation-proposal')).toHaveCount(2);
    await page.getByTestId('automation-accept-all').click();
    await expect(page.getByTestId('automation-none')).toBeVisible();
    await page.goto(`/#/assessment-results/${assessment}?tab=results`);
    await expect(page.getByTestId('ar-not-checked')).toContainText('No access to the backup server');
    await expect(page.locator('[data-testid="ar-row"][data-state="satisfied"]')).toContainText('gpresult: policy 7 is set');
  } finally {
    client?.kill();
    companion.kill();
    rmSync(home, { recursive: true });
  }
});

test('a question to a model on this computer', async ({ page }) => {
  await openExample(page);
  await useEnglishUi(page);
  await page.route('http://localhost:11434/**', async (route) => {
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (route.request().url().endsWith('/api/tags')) return route.fulfill({ headers, json: { models: [{ name: 'small:1b' }] } });
    const { messages } = route.request().postDataJSON() as { messages: { role: string; content: string }[] };
    const last = messages.at(-1)!;
    const message = last.role === 'tool' ? { role: 'assistant', content: `Found ${last.content}` } : { role: 'assistant', content: '', tool_calls: [{ function: { name: 'search', arguments: { text: 'wiki' } } }] };
    return route.fulfill({ headers, json: { message } });
  });
  for (const port of [9931, 8000]) await page.route(`http://localhost:${port}/**`, (route) => route.abort());
  // A real one: Playwright adds the permission to what it answers itself.
  const lmStudio = createServer((_req, res) => res.end('{"data":[{"id":"hidden"}]}'));
  await new Promise<void>((ready) => lmStudio.listen(1234, '127.0.0.1', ready));
  await page.goto('/#/settings?tab=automation&section=sharing');
  await page.getByTestId('sharing-all').check();
  await page.getByTestId('tab-connect').click();
  await page.getByTestId('local-find').click();
  // LM Studio runs, but forbids web pages; the others are not there.
  await expect(page.getByTestId('local-obstacle')).toHaveAttribute('data-server', 'lmstudio');
  await expect(page.getByTestId('local-model').locator('option')).toHaveText(['small:1b']);
  lmStudio.closeAllConnections();
  lmStudio.close();
  await page.getByTestId('automation-question').fill('Is there a wiki?');
  await page.getByTestId('automation-ask').click();
  await expect(page.getByTestId('automation-talk')).toContainText('Internes Wiki');
});
