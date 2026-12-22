/**
 * E2E: an SSP's page with the example environment (ADR-0078) — the same numbers as list and dashboard, the way to POA&M and
 * controls, the filter, a phone in both themes, and no movement with `prefers-reduced-motion`.
 * Decision IDs: ADR-0001, ADR-0078. Covers TEST-SSPSTATE-03.
 */
import { test, expect } from '@playwright/test';
import { useEnglishUi } from './i18nHelpers';

test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!localhost)/, (route) => route.abort());
  await page.goto('/#/assets');
  await page.getByTestId('assets-load-example').click();
  await expect(page.getByTestId('toast').first()).toBeVisible();
  await page.goto('/#/ssps');
  await page.getByTestId('ssp-item-link').filter({ hasText: 'Domänen-Controller' }).click();
  await expect(page.getByTestId('ssp-detail')).toBeVisible();
});

test('the state first, with the numbers of list and dashboard, and where they lead', async ({ page }) => {
  await useEnglishUi(page);
  await expect(page.getByTestId('ring-figure-implemented')).toContainText('71 %');
  await expect(page.getByTestId('ring-figure-implemented')).toContainText('12 of 17 controls');
  await expect(page.getByTestId('ring-figure-open')).toContainText('4');
  await expect(page.getByTestId('ring-figure-overdue')).toContainText('1');
  await expect(page.getByTestId('state-ring').locator('[data-mark="overdue"]')).toHaveCount(1);
  // The baseline needs a catalog that is not there (no network): the page says so.
  await expect(page.getByTestId('missing-library-catalogs')).toBeVisible();

  await page.getByTestId('ring-figure-implemented').getByRole('link').click();
  await page.getByTestId('ssp-status-filter').getByRole('button', { name: /Partial/ }).click();
  await expect(page.getByTestId('ssp-requirement')).toHaveCount(3);
  await page.reload();
  await expect(page.getByTestId('ssp-requirement')).toHaveCount(3);

  await page.getByTestId('ring-figure-overdue').getByRole('link').click();
  await expect(page).toHaveURL(/#\/poams\/./);
});

test('a phone, both themes: not wider than the window; reduced motion: nothing moves', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(page.getByTestId('ring-figure-implemented')).toContainText('71 %');
  for (const theme of ['light', 'dark']) {
    await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
    for (const tab of ['metadata', 'control-implementation']) {
      await page.getByTestId(`tab-${tab}`).click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${theme} ${tab}`).toBeLessThanOrEqual(0);
    }
  }
  expect(await page.getByTestId('ssp-state').evaluate((e) => e.getAnimations({ subtree: true }).length)).toBe(0);
});

test.afterEach(async ({ page }) => {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('talos');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
});
