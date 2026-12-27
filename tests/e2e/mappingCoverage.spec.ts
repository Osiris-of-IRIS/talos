/**
 * E2E: what Grundschutz++ work means for ISO 27001 (ADR-0073) — with the example SSPs, BSI's mapping and only the
 * Grundschutz++ catalog: a catalog control names its ISO control, the mapping's Coverage tab says how far it is covered
 * and by which SSP, the dashboard has the same numbers and fits every width. BSI's files are golden copies.
 * Decision IDs: ADR-0001, ADR-0073, ADR-0063, ADR-0071. Covers TEST-MAPUSE-05.
 */
import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { useEnglishUi } from './i18nHelpers';
import { THREATS_CATALOG_URL } from '../../src/config';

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

  await page.goto('/#/dashboard?tab=standards');
  await page.getByTestId('dashboard-standards-by-level-toggle').click();
  const line = page.locator('[data-testid^="dashboard-standards-row-"]');
  await expect(line.locator('td').nth(1)).toHaveText('7');
  await expect(line.locator('td').nth(4)).toHaveText(partial);

  // Every table of the dashboard fits, on a phone as blocks, in both languages (ADR-0079). The sidebar is open from 1000 px on.
  await page.route(THREATS_CATALOG_URL, (route) =>
    route.fulfill({ status: 200, contentType: 'text/csv', body: 'ID,Begriff,Definition,uuid\nG 0.14,Ausspähen von Informationen,,a\nG 0.30,Unberechtigte Nutzung,,b\n' }),
  );
  for (const language of ['en', 'de'] as const) {
    if (language === 'de') await page.getByTestId('language-switcher').selectOption('de');
    for (const [address, name] of [['implementation', 'control-by-ssp'], ['implementation&view=threats', 'risk-by-ssp'], ['implementation&view=threats', 'risk-by-threat'], ['assessments', 'assessment-by-ssp'], ['standards', 'standards-by-level']] as const) {
      await page.goto(`/#/dashboard?tab=${address}`);
      await page.reload();
      await page.getByTestId(`dashboard-${name}-toggle`).click();
      await expect(page.locator('.stackable')).toHaveCount(1);
      // Fonts differ between systems: a wide one, which the CI has as well.
      await page.addStyleTag({ content: '* { font-family: "DejaVu Sans", Verdana, sans-serif !important; }' });
      for (const width of [360, 600, 700, 800, 1000, 1280]) {
        await page.setViewportSize({ width, height: 780 });
        const over = () =>
          page.evaluate(() =>
            Math.max(
              document.documentElement.scrollWidth - innerWidth,
              ...[...document.querySelectorAll('.stackable')].map((e) => e.scrollWidth - e.parentElement!.clientWidth),
            ),
          );
        // The page takes a moment to follow the window.
        await expect.poll(over, `${language} ${width}`).toBeLessThanOrEqual(0);
        // The list of SSPs behind a number stays in the window, in every column.
        for (const button of await page.getByTestId('threat-ssps-toggle').all()) {
          await button.click();
          const panel = (await page.getByTestId('threat-ssps').boundingBox())!;
          expect(panel.x, `${language} ${width}`).toBeGreaterThanOrEqual(0);
          expect(panel.x + panel.width, `${language} ${width}`).toBeLessThanOrEqual(width);
          await page.keyboard.press('Escape');
        }
      }
    }
  }
});

test.afterEach(async ({ page }) => {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('talos');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
});
