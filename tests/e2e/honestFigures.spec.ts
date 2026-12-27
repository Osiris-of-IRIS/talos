/**
 * E2E: figures and input one can rely on, with the shipped example. A removed control of the baseline stays an open one until it is
 * added again; a bootstrap update names changed baselines and keeps the scope; of several audits on one day the last one
 * counts. BSI's files come from golden copies. Decision IDs: ADR-0001, ADR-0098, ADR-0053, ADR-0060. Covers TEST-HONEST-E2E-01.
 */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { useEnglishUi } from './i18nHelpers';

const bsi = (name: string) => readFileSync(fileURLToPath(new URL(`../data/bsi/${name}`, import.meta.url)), 'utf-8');
const UPSTREAM: Record<string, string> = {
  'Grundschutz++-resolved_catalog.json': bsi('grundschutz-plusplus-community-institute-excerpt.json'),
  'target_object_categories.csv': bsi('target_object_categories.csv'),
};

async function loadExample(page: Page) {
  await page.route(/^https?:\/\/(?!localhost)/, (route) => {
    const body = UPSTREAM[decodeURIComponent(route.request().url()).split('/').pop()!];
    return body ? route.fulfill({ status: 200, contentType: 'text/plain', body }) : route.abort();
  });
  await page.goto('/#/library');
  await page.getByTestId('library-item').first().getByRole('button').click();
  await expect(page.getByTestId('toast').filter({ hasText: 'Grundschutz++' })).toBeVisible();
  await page.goto('/#/assets');
  await page.getByTestId('assets-load-example').click();
  await expect(page.getByTestId('toast').filter({ hasText: 'example documents added' })).toBeVisible();
}

test('a removed control stays open until it is added; a bootstrap update keeps the scope', async ({ page }) => {
  test.slow(); // the bootstrap writes some 90 SSPs
  await page.goto('/#/faq');
  await useEnglishUi(page);
  await loadExample(page);
  await page.goto('/#/ssps');
  await page.getByRole('link', { name: 'ISMS', exact: true }).click();
  await expect(page.getByTestId('ring-figure-implemented')).toContainText('of 32 controls');
  const address = page.url().split('?')[0]!;

  await page.goto(`${address}/edit`);
  await page.getByTestId('tab-characteristics').click();
  await page.getByRole('textbox', { name: 'Authorization boundary' }).fill('Both sites, without the sales offices.');
  await page.getByTestId('tab-control-implementation').click();
  await page.getByTestId('ir-summary').last().click();
  await page.getByTestId('ir-remove').click();
  await page.getByTestId('save-ssp').click();
  await expect(page.getByTestId('ring-figure-implemented')).toContainText('of 32 controls');
  await page.getByRole('link', { name: '1 controls of the baseline are missing' }).click();
  await expect(page.getByTestId('ssp-missing-control')).toHaveCount(1);
  await page.getByTestId('ssp-missing-add').click();
  await expect(page.getByTestId('ssp-missing')).toHaveCount(0);

  await page.goto('/#/bootstrap');
  await page.getByTestId('bootstrap-methodology-bsi').check();
  await page.getByTestId('bootstrap-catalog-select').selectOption({ index: 1 });
  await page.getByTestId('bootstrap-next').click();
  await page.getByTestId('bootstrap-generate').click();
  await expect(page.getByTestId('bootstrap-rerun-baselines')).toContainText('ISMS');
  await page.getByTestId('bootstrap-rerun-update').click();
  await expect(page.getByTestId('bootstrap-result')).toBeVisible({ timeout: 30_000 });
  await page.goto(`${address}/edit`);
  await page.getByTestId('tab-characteristics').click();
  await expect(page.getByRole('textbox', { name: 'Authorization boundary' })).toHaveValue('Both sites, without the sales offices.');
});

test('of several audits on one day the last one counts, and a date in the future is not saved', async ({ page }) => {
  await page.goto('/#/faq');
  await useEnglishUi(page);
  await loadExample(page);
  const failed = async () => {
    await page.goto('/#/dashboard?tab=assessments');
    await page.getByTestId('dashboard-assessment-by-ssp-toggle').click();
    const row = page.getByTestId('dashboard-assessment-table').locator('tbody tr').filter({ hasText: 'Domänen-Controller' });
    return Number(await row.locator('td').nth(2).innerText());
  };
  await page.goto('/#/assessment-plans');
  await page.getByRole('link', { name: /Domänen-Controller/ }).first().click();
  await expect(page.getByTestId('ap-detail')).toBeVisible();
  const plan = page.url();
  const audit = async (outcome: 'satisfied' | 'not-satisfied') => {
    await page.goto(plan);
    await page.getByTestId('ap-record-results').click();
    const row = page.getByTestId('ar-row').first();
    await row.getByTestId('ar-outcome').selectOption(outcome);
    await page.getByTestId('save-ar').click();
    await expect(page.getByTestId('save-ar')).toHaveCount(0);
  };
  await audit('satisfied');
  const none = await failed();
  await audit('not-satisfied');
  expect(await failed()).toBe(none + 1);
  await audit('satisfied');
  expect(await failed()).toBe(none);
  await audit('not-satisfied');
  expect(await failed()).toBe(none + 1);

  await page.goto(plan);
  await page.getByTestId('ap-record-results').click();
  const row = page.getByTestId('ar-row').first();
  await row.getByTestId('ar-outcome').selectOption('satisfied');
  await row.getByTestId('ar-date').fill('2999-01-01');
  await page.getByTestId('save-ar').click();
  await expect(page.getByTestId('toast').filter({ hasText: 'in the future' })).toBeVisible();
  await expect(page.getByTestId('save-ar')).toBeVisible();
});

test.afterEach(async ({ page }) => {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('talos');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
});
