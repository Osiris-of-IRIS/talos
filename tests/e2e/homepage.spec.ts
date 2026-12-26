/**
 * E2E: the homepage (ADR-0081) in a real browser. Looking around: one click loads the example and BSI's documents, and
 * leads to the dashboard and to a starchart that shows something. Then: the setting, a zip that restores everything,
 * both themes, a phone, and no movement with `prefers-reduced-motion`.
 * Decision IDs: ADR-0001, ADR-0081, ADR-0074, ADR-0076. Covers TEST-HOME-02.
 */
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { useEnglishUi } from './i18nHelpers';

const bsi = (name: string) => readFileSync(fileURLToPath(new URL(`../data/bsi/${name}`, import.meta.url)), 'utf-8');
const FILES: [string, string][] = [
  ['Grundschutz++-resolved_catalog.json', 'grundschutz-plusplus-community-institute-excerpt.json'],
  ['Passwortrichtlinie-component_definition.json', 'passwortrichtlinie-component_definition.json'],
  ['ISO27001-AnnexA-to-GS++-mapping_collection.json', 'iso27001-mapping-excerpt.json'],
];

test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!localhost)/, (route) => {
    const url = decodeURIComponent(route.request().url());
    const file = FILES.find(([name]) => url.endsWith(name));
    // The second mapping is missing at BSI: the others must not suffer.
    return file ? route.fulfill({ status: 200, contentType: 'text/plain', body: bsi(file[1]) }) : route.fulfill({ status: 404 });
  });
  await page.goto('/');
  await useEnglishUi(page);
});

const loadExample = async (page: Page) => {
  await page.getByTestId('home-start-example').click();
  await expect(page.getByTestId('home-tour')).toBeFocused();
  await expect(page.getByTestId('ring')).toBeVisible();
};
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('look around: from one click to the starchart', async ({ page }) => {
  await loadExample(page);
  await expect(page.getByTestId('environment-retry')).toBeVisible();
  await expect(page.getByTestId('environment-status')).toContainText('IT-Grundschutz 2023');
  await expect(page.getByTestId('home-next-step')).toContainText('3 measures are overdue');
  await page.getByTestId('home-tour').getByTestId('starchart-link').click();
  await expect(page.getByTestId('starchart')).toBeVisible();
  await expect(page.getByRole('application', { name: /[1-9]\d* controls, [1-9]\d* relationships/ })).toBeVisible();
});

test('the setting changes the homepage and survives a reload', async ({ page }) => {
  await loadExample(page);
  await page.goto('/#/settings?tab=views');
  await page.getByTestId('settings-homepage-path').check();
  await page.goto('/#/');
  await expect(page.getByTestId('home-next-step')).toBeVisible();
  await expect(page.getByTestId('ring')).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('home-stage')).toHaveCount(3);
  await expect(page.getByTestId('ring')).toHaveCount(0);
});

test('the environment as a zip: saved, everything deleted, loaded again', async ({ page }) => {
  await loadExample(page);
  await expect(page.getByTestId('environment-retry')).toBeVisible();
  await page.goto('/#/assets');
  await page.getByTestId('tab-load').click();
  const download = page.waitForEvent('download');
  await page.getByTestId('environment-save').click();
  const file = await (await download).path();
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const request = indexedDB.deleteDatabase('talos');
        request.onsuccess = request.onerror = request.onblocked = () => resolve();
      }),
  );
  await page.reload();
  await useEnglishUi(page);
  await expect(page.getByTestId('assets-empty')).toBeVisible();
  await page.getByTestId('environment-load-input').setInputFiles({ name: 'mine.zip', mimeType: 'application/zip', buffer: readFileSync(file) });
  await expect(page.getByTestId('environment-status')).toContainText('3 documents from the BSI library are ready');
  await page.goto('/#/');
  await expect(page.getByTestId('ring-figure-implemented')).toContainText('75 of 106 controls'); // with the catalog, optional controls are apart (ADR-0098 §2)
});

for (const theme of ['light', 'dark']) {
  test(`fits a phone and stays still when asked to (${theme})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 360, height: 780 });
    await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
    await expect.poll(() => overflow(page)).toBe(0);
    await loadExample(page);
    await expect.poll(() => overflow(page)).toBe(0);
    expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length)).toBe(0);
  });
}

test.afterEach(async ({ page }) => {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const request = indexedDB.deleteDatabase('talos');
        request.onsuccess = request.onerror = request.onblocked = () => resolve();
      }),
  );
});
