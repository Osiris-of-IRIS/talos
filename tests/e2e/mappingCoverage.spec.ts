/**
 * E2E: what Grundschutz++ work means for ISO 27001 (ADR-0073) — with the example SSPs, BSI's mapping and only the
 * Grundschutz++ catalog: a catalog control names its ISO control, the mapping's Coverage tab says how far it is covered
 * and by which SSP, the dashboard has the same numbers. BSI's files are golden copies.
 * Decision IDs: ADR-0001, ADR-0073, ADR-0063, ADR-0071. Covers TEST-MAPUSE-05.
 */
import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { useEnglishUi } from './i18nHelpers';

const bsi = (name: string) => fileURLToPath(new URL(`../data/bsi/${name}`, import.meta.url));

test('from the catalog to the coverage of ISO 27001', async ({ page }) => {
  await page.route(/^https?:\/\/(?!localhost)/, (route) => route.abort());
  await page.goto('/#/catalogs');
  await useEnglishUi(page);
  await page.getByTestId('catalog-upload-input').setInputFiles(bsi('grundschutz-plusplus-community-institute-excerpt.json'));
  await expect(page.getByTestId('catalog-item')).toHaveCount(1);
  await page.goto('/#/assets');
  await page.getByTestId('assets-load-example').click();
  await expect(page.getByTestId('toast').filter({ hasText: 'example documents added' })).toBeVisible();
  await page.goto('/#/mappings');
  await page.getByTestId('mapping-upload-input').setInputFiles(bsi('iso27001-mapping-excerpt.json'));
  await expect(page.getByTestId('mapping-item')).toHaveCount(1);

  // Catalog page: the ISO control, though the mapping names the Kernel and the catalog here is Grundschutz++.
  await page.goto('/#/catalogs');
  await page.getByTestId('catalog-item').getByRole('link').first().click();
  await page.getByTestId('tab-controls').click();
  const related = page.getByTestId('related-controls').filter({ hasText: '5.17' }).first();
  await expect(related).toContainText('5.17 (subset of this control)');
  await related.getByRole('link', { name: '5.17' }).click();
  await expect(page.getByTestId('mapping-search')).toHaveValue('5.17');

  // Coverage tab.
  await page.getByTestId('tab-coverage').click();
  await expect(page.getByTestId('coverage-mapped')).toHaveText('7');
  await expect(page.getByTestId('coverage-row')).toHaveCount(7);
  await expect(page.getByTestId('coverage-count-full')).toHaveText('0 (0 %)'); // the excerpt has no "equal" entries
  await page.getByTestId('coverage-filter').selectOption('partial');
  const row = page.getByTestId('coverage-row').first();
  await row.locator('summary').first().click();
  await expect(row.getByRole('link').first()).toBeVisible();
  const partial = (await page.getByTestId('coverage-count-partial').innerText()).split(' ')[0]!;
  expect(Number(partial)).toBeGreaterThan(0);

  await page.goto('/#/dashboard');
  const line = page.locator('[data-testid^="dashboard-standards-row-"]');
  await expect(line.locator('td').nth(1)).toHaveText('7');
  await expect(line.locator('td').nth(4)).toHaveText(partial);
});

test.afterEach(async ({ page }) => {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('talos');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
});
