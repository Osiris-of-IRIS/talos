/**
 * E2E: star clusters of a catalog's groups (ADR-0080) — BSI's practices in their colours in both themes, no wider than a phone,
 * and the way to the starchart and back, from a catalog and from a profile.
 * Decision IDs: ADR-0001, ADR-0080. Covers TEST-CATSTAR-04.
 */
import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { useEnglishUi } from './i18nHelpers';

const catalog = fileURLToPath(new URL('../data/bsi/grundschutz-plusplus-community-institute-excerpt.json', import.meta.url));

test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!localhost)/, (route) => route.abort());
  await page.goto('/#/assets');
  await useEnglishUi(page);
  await page.getByTestId('assets-load-example').click();
  await expect(page.getByTestId('toast').first()).toBeVisible();
  await page.goto('/#/catalogs');
  await page.getByTestId('catalog-upload-input').setInputFiles(catalog);
  await page.getByTestId('catalog-item-link').click();
  await expect(page.getByTestId('catalog-detail')).toBeVisible();
});

test('practices have their colours, and nothing is wider than a phone', async ({ page }) => {
  await page.getByTestId('tab-grouping').click();
  const row = page.getByTestId('catalog-group-toggle').filter({ hasText: 'Konfiguration' });
  await expect(row).toContainText(/\d+ controls in \d+ subgroups? · Technical/);
  await expect(row.locator('.group-star')).toHaveCSS('fill', 'rgb(37, 94, 37)');
  while (await page.getByTestId('toast-dismiss').count()) await page.getByTestId('toast-dismiss').first().click();
  await page.getByTestId('theme-toggle').click();
  await expect(row.locator('.group-star')).toHaveCSS('fill', 'rgb(101, 204, 101)');

  await page.setViewportSize({ width: 360, height: 780 });
  await page.reload();
  await row.click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test('to the starchart and back, from a catalog and a profile', async ({ page }) => {
  await page.getByTestId('tab-controls').click();
  await page.getByTestId('artifact-more-toggle').click();
  await page.getByTestId('starchart-link').click();
  await expect(page.getByTestId('starchart-canvas')).toHaveAccessibleName(/^Star chart: 113 controls, [1-9]/);
  await page.reload();
  await page.getByTestId('starchart-back').click();
  await expect(page).toHaveURL(/#\/catalogs\/.+tab=controls/);

  await page.goto('/#/profiles');
  await page.getByTestId('profile-item-link').filter({ hasText: 'Domänen-Controller' }).click();
  await page.getByTestId('starchart-link').click();
  await expect(page.getByTestId('starchart-canvas')).toHaveAccessibleName(/^Star chart: 18 controls/);
  await expect(page.getByTestId('starchart-back')).toContainText('Domänen-Controller');
});

test.afterEach(async ({ page }) => {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('talos');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
});
