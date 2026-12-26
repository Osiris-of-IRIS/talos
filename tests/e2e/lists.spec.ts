/**
 * E2E: the document lists (ADR-0077) with the example environment — nothing is wider than a phone, the menu stays in
 * place in both themes and works by keyboard, deleting asks, and an SSP's row says the same as its segment of the ring.
 * The tabs of a page are one row on a phone (ADR-0047), the assets blocks with their own "select all" (ADR-0079).
 * Decision IDs: ADR-0001, ADR-0047, ADR-0077, ADR-0079. Covers TEST-LIST-03.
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

test('a phone: the tabs are one row with the open one in view, also by keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.getByTestId('ssp-item').first().getByRole('link').first().click();
  await expect(page.getByRole('tablist')).toBeVisible();
  const address = page.url().split('?')[0]!;
  for (const suffix of ['', '/edit']) {
    await page.goto(`${address}${suffix}?tab=back-matter`);
    const strip = page.getByRole('tablist');
    await strip.scrollIntoViewIfNeeded(); // the state of the SSP stands above it
    await expect(page.getByTestId('tab-back-matter')).toBeInViewport({ ratio: 0.98 });
    await expect(strip).toHaveAttribute('data-more', 'start');
    const tops = await strip.getByRole('tab').evaluateAll((tabs) => tabs.map((t) => Math.round(t.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(1);
    expect(await strip.evaluate((e) => e.scrollHeight - e.clientHeight)).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    // Round to the first tab by keyboard: the strip follows.
    await page.getByTestId('tab-back-matter').press('ArrowRight');
    await expect(page.getByTestId('tab-metadata')).toBeInViewport({ ratio: 0.98 });
    await expect(strip).toHaveAttribute('data-more', 'end');
  }
});

test('assets: blocks with a "select all" of their own on a phone, a table where there is room', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/#/assets');
  const table = page.getByTestId('assets-table');
  await expect(page.getByTestId('assets-row')).toHaveCount(25); // of 97 (ADR-0106)
  expect(await table.evaluate((e) => e.scrollWidth - e.parentElement!.clientWidth)).toBeLessThanOrEqual(0);
  await expect(page.getByTestId('assets-select-all')).toBeHidden();
  await page.getByTestId('assets-select-all-stacked').check();
  await expect(page.getByTestId('assets-select-item').last()).toBeChecked();
  // Checkbox and name side by side.
  const [box, name] = await page.getByTestId('assets-row').first().getByRole('cell').evaluateAll((cells) => cells.map((c) => c.getBoundingClientRect().top));
  expect(Math.abs(box! - name!)).toBeLessThan(4);

  await page.setViewportSize({ width: 800, height: 780 });
  await expect(page.getByTestId('assets-select-all-stacked')).toBeHidden();
  await expect(page.getByTestId('assets-select-all')).toBeChecked();
  await expect(page.getByRole('columnheader')).toHaveCount(5);
});

test('same numbers as the ring; the menu by keyboard; deleting asks', async ({ page }) => {
  await useEnglishUi(page);
  const row = page.getByTestId('ssp-item').filter({ hasText: 'Finanzbuchhaltung' });
  await expect(row).toContainText('69 % implemented');
  await expect(row).toContainText('3 open · 1 overdue');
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
