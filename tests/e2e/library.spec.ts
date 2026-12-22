/**
 * E2E: the BSI library page (ADR-0065) — Grundschutz++ first, search over remarks, type filter and the
 * hint about hidden types. Offline: only the bundled index is read. Covers TEST-LIB-12.
 */
import { test, expect } from '@playwright/test';
import { useEnglishUi } from './i18nHelpers';

test('search and filter the BSI library', async ({ page }) => {
  await page.goto('/#/library');
  await useEnglishUi(page);
  const items = page.getByTestId('library-item');
  await expect(items.first()).toContainText('Grundschutz++');
  await page.getByTestId('library-search').fill('Katalogautoren');
  await page.getByTestId('library-other-types').getByRole('button').click();
  await expect(items).toHaveCount(1);
  await expect(items).toContainText('BSI Stand der Technik Kernel');
  await expect(page.getByTestId('library-excerpt')).toContainText('Katalogautoren');
  await page.getByTestId('library-search').fill('');
  await page.getByTestId('library-type-toggle').click();
  await page.getByTestId('library-type-filter').getByLabel('Mappings').check();
  await page.keyboard.press('Escape');
  await expect(items).toHaveCount(2);
  // The adopt buttons share one right edge.
  const right = await items.getByRole('button').evaluateAll((b) => b.map((x) => Math.round(x.getBoundingClientRect().right)));
  expect(new Set(right).size).toBe(1);
});
