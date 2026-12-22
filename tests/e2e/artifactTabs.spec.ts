/**
 * E2E: upload a catalog, open its read page from the list, switch tabs, deep-link into Controls,
 * and use the back button (ADR-0047 §2, §5). Follows docs/testing.md. Decision IDs: ADR-0047, ADR-0008.
 * Covers TEST-TABS-E2E-01 (feature_registry PLAT-009).
 */
import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const catalog = fileURLToPath(new URL('../data/catalog-minimal.json', import.meta.url));

test('catalog read page: tabs, deep link, back button', async ({ page }) => {
  await page.goto('/#/catalogs');
  await page.getByTestId('catalog-upload-input').setInputFiles(catalog);
  await page
    .getByTestId('catalog-item')
    .getByRole('link', { name: 'BSI Kernel (excerpt)' })
    .click();

  await expect(page.getByTestId('catalog-detail')).toBeVisible();
  await expect(page.getByTestId('tab-metadata')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('metadata-view')).toBeVisible();

  await page.getByTestId('tab-grouping').click();
  await page.getByTestId('catalog-group-toggle').first().click();
  await expect(page.getByTestId('catalog-group-control')).toHaveCount(1);
  await expect(page.getByTestId('catalog-group-control')).toBeVisible();

  await page.getByTestId('tab-controls').click();
  await expect(page).toHaveURL(/\?tab=controls$/);
  await expect(page.getByTestId('catalog-control')).toHaveCount(1);

  await page.goBack();
  await expect(page.getByTestId('tab-grouping')).toHaveAttribute('aria-selected', 'true');

  // Deep link straight into the Controls tab.
  const url = page.url().replace(/\?tab=grouping$/, '?tab=controls');
  await page.goto(url);
  await expect(page.getByTestId('tab-controls')).toHaveAttribute('aria-selected', 'true');

  // Keyboard: ArrowLeft moves to Groups.
  await page.getByTestId('tab-controls').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('tab-grouping')).toBeFocused();
  await expect(page.getByTestId('tab-grouping')).toHaveAttribute('aria-selected', 'true');
});

test.afterEach(async ({ page }) => {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('talos');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
});
