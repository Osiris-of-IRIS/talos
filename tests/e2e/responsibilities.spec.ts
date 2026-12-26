/**
 * Responsibilities from end to end (ADR-0099, ADR-0100): the example shows who is responsible and what is open; a bootstrap run assigns a
 * practice; a person gets a file, answers on the answer page, and the answer is accepted. Also at the width of a phone.
 * Decision IDs: ADR-0001, ADR-0099, ADR-0100. Covers TEST-RESP-E2E-01.
 */
import { readFileSync } from 'node:fs';
import { expect, test, type Download, type Page } from '@playwright/test';

const golden = (name: string) => readFileSync(new URL(`../data/bsi/${name}`, import.meta.url), 'utf8');

test.beforeEach(async ({ page }) => {
  await page.route('https://raw.githubusercontent.com/**', (route) => {
    const url = decodeURIComponent(route.request().url());
    if (url.endsWith('Grundschutz++-resolved_catalog.json')) return route.fulfill({ body: golden('grundschutz-plusplus-community-institute-excerpt.json') });
    if (url.endsWith('Passwortrichtlinie-component_definition.json')) return route.fulfill({ body: golden('passwortrichtlinie-component_definition.json') });
    if (url.endsWith('target_object_categories.csv')) return route.fulfill({ body: golden('target_object_categories.csv') });
    return route.fulfill({ status: 404 });
  });
  await page.goto('/talos/#/assets');
  await page.getByTestId('assets-load-example').click();
  await expect(page.getByTestId('assets-count')).toBeVisible({ timeout: 30_000 });
});

const open = (page: Page, path: string) => page.goto(`/talos/#${path}`);
const asJson = async (d: Download) => ({ name: d.suggestedFilename(), mimeType: 'application/json', buffer: readFileSync(await d.path()) });
const practice = (page: Page, key: string) => page.locator(`[data-testid="practice-row"][data-practice="${key}"]`);

test('the example says who is responsible, and a run assigns what is open', async ({ page }) => {
  await open(page, '/responsibilities');
  await expect(practice(page, 'BER')).toContainText('IT-Betrieb: Selin Aydin');
  await expect(practice(page, 'REA')).toContainText(/nobody|niemand/);

  await open(page, '/bootstrap');
  await page.getByTestId('bootstrap-methodology-bsi').check();
  await page.getByTestId('bootstrap-catalog-select').selectOption({ index: 1 });
  await page.getByTestId('bootstrap-next').click();
  await page.getByTestId('resp-open').click();
  const rea = page.locator('[data-testid="resp-row"][data-practice="REA"]');
  await rea.getByRole('combobox').first().selectOption('incident-response');
  await page.getByTestId('bootstrap-generate').click();
  await page.getByTestId('bootstrap-rerun-update').click();
  await expect(page.getByTestId('bootstrap-result')).toBeVisible({ timeout: 30_000 });

  await open(page, '/responsibilities');
  await expect(practice(page, 'REA')).not.toContainText(/nobody|niemand/);
  // The assistant started from what the example had.
  await expect(practice(page, 'BER')).toContainText('IT-Betrieb: Selin Aydin');
});

test('a person answers, and the answer is accepted', async ({ page }) => {
  await open(page, '/responsibilities');
  await expect(practice(page, 'GEB')).toBeVisible(); // BSI's catalog is there
  await open(page, '/responsibilities?tab=people');
  const mirko = page.getByTestId('person').filter({ hasText: 'Mirko Haas' });
  await expect(mirko.getByTestId('person-mail')).toHaveAttribute('href', /^mailto:mirko\.haas%40community-institute\.example\?/);
  const [request] = await Promise.all([page.waitForEvent('download'), mirko.getByTestId('person-file').click()]);

  await open(page, '/responsibilities/answer');
  await page.getByTestId('answer-request').setInputFiles(await asJson(request));
  const keys = page.getByTestId('answer-item').filter({ hasText: 'GEB.7.1' });
  await keys.getByTestId('answer-other').check();
  await keys.getByTestId('answer-other-name').fill('Otto Neu');
  const [answer] = await Promise.all([page.waitForEvent('download'), page.getByTestId('answer-save').click()]);

  await open(page, '/responsibilities?tab=people');
  await page.getByTestId('answer-file').setInputFiles(await asJson(answer));
  await page.getByTestId('answer-outcome').getByRole('link').click();
  await expect(page.getByTestId('automation-proposal')).toContainText('Otto Neu');
  await page.getByTestId('automation-accept').click();
  await expect(page.getByTestId('automation-none')).toBeVisible();
  await open(page, '/responsibilities?tab=people');
  await expect(page.getByTestId('person').filter({ hasText: 'Otto Neu' }).getByTestId('person-duties')).toHaveText('1');
});

for (const path of ['/responsibilities', '/responsibilities?tab=roles', '/responsibilities?tab=gaps', '/responsibilities?tab=people', '/responsibilities/answer', '/bootstrap'])
  test(`fits a phone: ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await open(page, path);
    if (path === '/bootstrap') {
      await page.getByTestId('bootstrap-methodology-bsi').check();
      await page.getByTestId('bootstrap-catalog-select').selectOption({ index: 1 });
      await page.getByTestId('bootstrap-next').click();
      await page.getByTestId('resp-open').click();
      await page.getByTestId('resp-within').first().click();
    }
    await expect(page.locator('h1')).toBeVisible();
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });
