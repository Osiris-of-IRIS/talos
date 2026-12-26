/**
 * E2E: the business processes of the example decide the protection need of its assets (ADR-0110): one asset stays lower with a reason, the
 * others are taken over, the SSPs follow, and a new process is added. Decision IDs: ADR-0001, ADR-0110. Covers TEST-NEED-E2E-01.
 */
import { expect, test } from '@playwright/test';
import { useEnglishUi } from './i18nHelpers';

test('from the processes of the example to assets and SSPs', async ({ page }) => {
  await page.route('https://raw.githubusercontent.com/**', (route) => route.fulfill({ status: 404, body: '' }));
  await page.goto('/#/assets');
  await useEnglishUi(page);
  await page.getByTestId('assets-load-example').click();
  await expect(page.getByTestId('assets-count')).toBeVisible({ timeout: 20_000 });

  await page.locator('nav a[href="#/processes"]').first().click();
  await expect(page.getByTestId('process-row')).toHaveCount(7);
  await expect(page.getByTestId('process-row').first()).toContainText('GP-02'); // its order is 1
  await page.getByTestId('tab-assets').click();
  const raise = page.getByTestId('need-raise');
  await expect(raise.getByTestId('need-row')).toHaveCount(20);

  // The need of the desktop PCs comes through the mail program: one of them stays lower.
  await raise.getByRole('row', { name: /Clients der Einkaufsabteilung/ }).getByRole('checkbox').check();
  await page.getByTestId('need-keep').click();
  await page.getByTestId('need-keep-reason').fill('Mail stays on the server');
  await page.getByTestId('decision-confirm').click();
  await expect(page.getByTestId('need-kept')).toContainText('Mail stays on the server');
  await expect(raise.getByTestId('need-row')).toHaveCount(19);

  await page.getByTestId('need-raise-all').check();
  await page.getByTestId('need-detail-all').check();
  await page.getByTestId('need-apply').click();
  await expect(page.getByTestId('need-nothing')).toBeVisible();
  await page.getByTestId('need-ssps-update').click();
  await expect(page.getByTestId('need-ssps')).toHaveCount(0);

  // It is all there after a reload.
  await page.reload();
  await expect(page.getByTestId('need-nothing')).toBeVisible();
  await expect(page.getByTestId('need-kept')).toBeVisible();

  await page.getByTestId('tab-list').click();
  await page.getByTestId('process-new').click();
  await page.getByTestId('process-id').fill('GP-08');
  await page.getByTestId('process-name').fill('Einkaufen');
  await page.getByTestId('process-assets-search').fill('Clients der Einkauf');
  await page.getByTestId('process-asset').check();
  await page.getByTestId('process-information-add').click();
  await page.getByTestId('process-save').click();
  await expect(page.getByTestId('process-row')).toHaveCount(8);
});

test('the pages fit a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/#/assets');
  await page.getByTestId('assets-load-example').click();
  await expect(page.getByTestId('assets-count')).toBeVisible({ timeout: 20_000 });
  for (const path of ['/#/processes', '/#/processes?tab=information', '/#/processes?tab=assets', '/#/processes/new']) {
    await page.goto(path);
    await expect(page.locator('main h1')).toBeVisible();
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), path).toBeLessThanOrEqual(0);
  }
});
