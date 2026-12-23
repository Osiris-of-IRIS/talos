/**
 * E2E: mapping collections (ADR-0071) — adopt BSI's ISO 27001 mapping from the library, import the catalog
 * it names with one click, see its controls by name, filter, download. BSI's files are golden copies.
 * Decision IDs: ADR-0001, ADR-0071, ADR-0039, ADR-0067. Covers TEST-MAP-03.
 */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { useEnglishUi } from './i18nHelpers';

const bsi = (name: string) => readFileSync(fileURLToPath(new URL(`../data/bsi/${name}`, import.meta.url)), 'utf-8');

test('from the BSI library to the mapped controls', async ({ page }) => {
  await page.route(/^https?:\/\/(?!localhost)/, (route) => {
    const url = decodeURIComponent(route.request().url());
    const body = url.endsWith('ISO27001-AnnexA-to-GS++-mapping_collection.json')
      ? bsi('iso27001-mapping-excerpt.json')
      : url.endsWith('BSI-Stand-der-Technik-Kernel-catalog.json')
        ? bsi('grundschutz-plusplus-community-institute-excerpt.json') // the same controls, resolved from the Kernel
        : undefined;
    return body ? route.fulfill({ status: 200, contentType: 'text/plain', body }) : route.abort();
  });
  await page.goto('/#/library');
  await useEnglishUi(page);
  await page.getByTestId('library-type-toggle').click();
  await page.getByTestId('library-type-filter').getByLabel('Mappings').check();
  await page.keyboard.press('Escape');
  await page.getByTestId('library-item').filter({ hasText: 'ISO27001' }).getByRole('button').click();
  await expect(page.getByTestId('toast').filter({ hasText: 'adopted into' })).toBeVisible();

  await page.goto('/');
  await page.locator('main').getByRole('link', { name: /Mappings/ }).click();
  await page.getByTestId('mapping-item').getByRole('link').first().click();
  await expect(page.getByTestId('mapping-detail')).toBeVisible();
  await page.getByTestId('tab-mappings').click();
  const row = page.getByTestId('mapping-row').filter({ hasText: '5.17' });
  await expect(row).toHaveCount(1);
  const before = await row.innerText();

  // The Kernel is an open reference until it is imported.
  await page.getByTestId('open-reference').filter({ hasText: 'Kernel' }).getByTestId('open-reference-import').click();
  await expect(page.getByTestId('open-reference').filter({ hasText: 'Kernel' })).toHaveCount(0);
  await expect(row).not.toHaveText(before);
  await expect(row.locator('[data-resolved="true"]').first()).toBeVisible();

  await page.getByTestId('mapping-search').fill('5.17');
  await expect(page.getByTestId('mapping-row')).toHaveCount(1);
  const download = page.waitForEvent('download');
  await page.getByTestId('download-artifact').click();
  await page.getByRole('dialog').getByRole('button', { name: /draft/i }).click(); // BSI's file has fields OSCAL does not know
  expect((await download).suggestedFilename()).toContain('mapping');
});

test.afterEach(async ({ page }) => {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('talos');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
});
