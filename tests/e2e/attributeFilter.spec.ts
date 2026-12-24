/**
 * E2E: tailoring by BSI's attributes — filter by level and threat in the profile editor, select what is shown, save; the
 * same filter on the read pages; it fits a phone; what a selection requires. Decision IDs: ADR-0001, ADR-0097. Covers TEST-ATTR-E2E-01, TEST-PREREQ-E2E-01.
 */
import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { useEnglishUi } from './i18nHelpers';
import { THREATS_CATALOG_URL } from '../../src/config';

const catalog = fileURLToPath(new URL('../data/catalog-bsi-attributes.json', import.meta.url));

test.beforeEach(async ({ page }) => {
  await page.route(THREATS_CATALOG_URL, (route) =>
    route.fulfill({ status: 200, contentType: 'text/csv', body: 'ID,Begriff,Definition,uuid\nG 0.18,Fehlplanung,,a\nG 0.19,Offenlegung,,b\n' }),
  );
  await page.goto('/#/catalogs');
  await useEnglishUi(page);
  await page.getByTestId('catalog-upload-input').setInputFiles(catalog);
  await expect(page.getByTestId('catalog-item')).toHaveCount(1);
  await page.goto('/#/profiles/new');
  await page.getByTestId('md-title').fill('Normal level');
  await page.getByTestId('tab-imports').click();
  await page.getByTestId('profile-import-picker-input').fill('BSI attributes');
  await page.getByText('Catalog with BSI attributes').click();
  await page.getByTestId('profile-import-add').click();
  await page.getByTestId('profile-import-mode-by-id').check();
});

test('selects the controls of one level and one threat', async ({ page }) => {
  await page.getByRole('checkbox', { name: /^Normal/ }).check();
  await expect(page.getByTestId('control-checklist-item')).toHaveCount(3);
  await page.getByTestId('attribute-threats-toggle').click();
  await page.getByRole('checkbox', { name: /G 0\.18 Fehlplanung/ }).check();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('control-checklist-item')).toHaveCount(1);
  await page.getByRole('checkbox', { name: 'Show them anyway' }).check();
  await page.getByTestId('control-checklist-select-shown').click();
  await page.getByTestId('save-profile').click();
  await expect(page.getByTestId('profile-detail')).toBeVisible();
  await page.getByTestId('tab-imports').click();
  await expect(page.getByTestId('profile-detail-include-control')).toHaveCount(2);
});

test('names what the selection requires and adds it', async ({ page }) => {
  await page.getByRole('checkbox', { name: /^Normal/ }).check();
  await page.getByTestId('control-checklist-select-shown').click();
  await expect(page.getByTestId('prerequisite')).toHaveText([/T\.4 .*T\.2/, /T\.5 .*T\.4/]);
  await page.getByTestId('prerequisites-add').click();
  await expect(page.getByTestId('prerequisites')).toHaveCount(0);
  await expect(page.getByTestId('control-checklist-count')).toContainText('5');
  await page.getByTestId('save-profile').click();
  await page.getByTestId('tab-imports').click();
  await expect(page.getByTestId('profile-detail-include-control')).toHaveCount(5);
});

test('names what others require of the excluded controls, and takes it back (ADR-0097 §13)', async ({ page }) => {
  await page.getByTestId('profile-import-mode-all').check();
  await page.getByTestId('profile-import-exclude-toggle').check();
  const list = page.getByTestId('profile-import-exclude-checklist');
  await list.getByRole('checkbox', { name: /Shield cables/ }).check();
  await expect(list.getByTestId('prerequisite')).toHaveText([/T\.4 .*T\.2/]);
  await list.getByTestId('prerequisites-add').click();
  await expect(list.getByTestId('prerequisites')).toHaveCount(0);
  await expect(list.getByRole('checkbox', { name: /Shield cables/ })).not.toBeChecked();
});

test('narrows the catalog and the profile page too; a catalog keeps it in the address', async ({ page }) => {
  await page.getByTestId('control-checklist-select-shown').click();
  await page.getByTestId('save-profile').click();
  await page.getByTestId('tab-imports').click();
  await expect(page.getByTestId('profile-detail-include-control')).toHaveCount(5);
  await page.getByRole('checkbox', { name: /^Normal/ }).check();
  await expect(page.getByTestId('profile-detail-include-control')).toHaveCount(3);
  await page.getByTestId('profile-detail-import').getByRole('link', { name: 'Catalog with BSI attributes' }).click();
  await page.getByTestId('tab-controls').click();
  await page.getByRole('checkbox', { name: /^Elevated/ }).check();
  await expect(page.getByTestId('catalog-control')).toHaveCount(2);
  await page.reload();
  await expect(page.getByTestId('catalog-control')).toHaveCount(2);
  await expect(page.getByRole('checkbox', { name: /^Elevated/ })).toBeChecked();
});

test('fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.getByTestId('attribute-filter-more').click();
  await page.getByTestId('attribute-threats-toggle').click();
  const panel = (await page.getByTestId('attribute-threats').boundingBox())!;
  expect(panel.x).toBeGreaterThanOrEqual(0);
  expect(panel.x + panel.width).toBeLessThanOrEqual(375);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test.afterEach(async ({ page }) => {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('talos');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
});
