/**
 * E2E: the real companion and a real page (ADR-0092): download it, connect, a tool reads what is shared and proposes, the user accepts,
 * and the document says where the change came from. Also Ollama, answered by the test.
 * Decision IDs: ADR-0001, ADR-0092. Covers TEST-AUTO-E2E-01.
 */
import { expect, test, type Page } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { useEnglishUi } from './i18nHelpers';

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

test('a question to Ollama', async ({ page }) => {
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
  await page.goto('/#/settings?tab=automation&section=sharing');
  await page.getByTestId('sharing-all').check();
  await page.getByTestId('tab-connect').click();
  await page.getByTestId('automation-ollama-find').click();
  await page.getByTestId('automation-question').fill('Is there a wiki?');
  await page.getByTestId('automation-ask').click();
  await expect(page.getByTestId('automation-talk')).toContainText('Internes Wiki');
});
