/**
 * E2E: the document lists (ADR-0077) with the example environment — nothing is wider than a phone, the menu stays in
 * place in both themes and works by keyboard, deleting asks, and an SSP's row says the same as its segment of the ring.
 * Decision IDs: ADR-0001, ADR-0077. Covers TEST-LIST-03.
 */
import { test, expect } from '@playwright/test';
import { useEnglishUi } from './i18nHelpers';

const PAGES = ['catalogs', 'profiles', 'mappings', 'component-definitions', 'ssps', 'assessment-plans', 'assessment-results', 'poams', 'assets'];

test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!localhost)/, (route) => route.abort());
  await page.goto('/#/assets');
  await page.getByTestId('assets-load-example').click();
  await expect(page.getByTestId('toast').first()).toBeVisible();
  await page.goto('/#/ssps');
  await expect(page.getByTestId('ssp-item')).toHaveCount(6);
});

test('a phone: no page is wider than the window, in German, the longer language', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.reload();
  for (const path of PAGES) {
    await page.goto(`/#/${path}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForTimeout(150);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), path).toBeLessThanOrEqual(0);
  }
});

test('tables of plans, results and POA&Ms fit a phone and a desktop, read page and editor', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.reload();
  for (const [path, item, tab] of [['assessment-plans', 'ap', 'controls'], ['assessment-results', 'ar', 'results'], ['poams', 'poam', 'items']] as const) {
    await page.goto(`/#/${path}`);
    await page.getByTestId(`${item}-item-link`).first().click();
    await expect(page.getByRole('tablist')).toBeVisible();
    const address = page.url().split('?')[0]!;
    for (const suffix of ['', '/edit']) {
      await page.goto(`${address}${suffix}?tab=${tab}`);
      await expect(page.locator('.stackable tbody tr').first()).toBeVisible();
      // The sidebar stays closed, as the page began narrow.
      for (const width of [360, 1000, 1280]) {
        await page.setViewportSize({ width, height: 780 });
        await expect
          .poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), { message: `${path}${suffix} ${width}` })
          .toBeLessThanOrEqual(0);
      }
      await page.setViewportSize({ width: 360, height: 780 });
    }
  }
});

test('same numbers as the ring; the menu by keyboard; deleting asks', async ({ page }) => {
  await useEnglishUi(page);
  const row = page.getByTestId('ssp-item').filter({ hasText: 'Finanzbuchhaltung' });
  await expect(row).toContainText('69 % implemented');
  await expect(row).toContainText('3 open · ⏰ 1 overdue');
  const menus = page.getByRole('button', { name: /^Actions for/ });
  const rights = await menus.evaluateAll((buttons) => buttons.map((b) => Math.round(b.getBoundingClientRect().right)));
  expect(new Set(rights).size).toBe(1);

  await row.getByRole('button', { name: /^Actions for/ }).focus();
  await page.keyboard.press('Enter');
  await expect(row.getByRole('button', { name: 'Delete' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(row.getByRole('button', { name: 'Delete' })).toHaveCount(0);
  await page.keyboard.press('Enter');
  page.once('dialog', (dialog) => dialog.accept());
  await row.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByTestId('ssp-item')).toHaveCount(5);

  await page.goto('/#/dashboard');
  await expect(page.getByTestId('ring').getByRole('link', { name: /^Domänen-Controller: 71 % implemented, 4 open, 1 overdue/ })).toBeVisible();
  await page.goto('/#/ssps');
  await expect(page.getByTestId('ssp-item').filter({ hasText: 'Domänen-Controller' })).toContainText(/71 % implemented/);
});

test.afterEach(async ({ page }) => {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('talos');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
});
