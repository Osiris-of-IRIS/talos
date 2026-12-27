/**
 * Less scrolling (ADR-0106, ADR-0107): the header of a document, the tabs of Assets, the tree of the SSP groups, the first tab of the automation
 * and the result of a bootstrap run, with the example. Decision IDs: ADR-0001, ADR-0106, ADR-0107. Covers TEST-LESSSCROLL-E2E-01.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { TARGET_OBJECT_CATEGORIES_URL } from '../../src/config';
import { useEnglishUi } from './i18nHelpers';

const file = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const catalog = readFileSync(file('../data/bsi/grundschutz-plusplus-community-institute-excerpt.json'), 'utf8');
const categories = readFileSync(file('../data/bsi/target_object_categories.csv'), 'utf8');

test.beforeEach(async ({ page }) => {
  await page.route('https://raw.githubusercontent.com/**', (route) => {
    const url = decodeURIComponent(route.request().url());
    if (route.request().url() === TARGET_OBJECT_CATEGORIES_URL) return route.fulfill({ contentType: 'text/csv', body: categories });
    return url.includes('Grundschutz++-resolved_catalog.json') ? route.fulfill({ contentType: 'application/json', body: catalog }) : route.fulfill({ status: 404, body: '' });
  });
  await page.goto('/#/assets');
  await useEnglishUi(page);
  await page.getByTestId('assets-load-example').click();
  await expect(page.getByTestId('assets-count')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.environment-status progress')).toHaveCount(0, { timeout: 20_000 });
});

const box = async (page: Page, selector: string) => (await page.locator(selector).boundingBox())!;
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('the actions of a document stand at the top right, and the title takes the rest', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/#/assessment-plans');
  await page.getByTestId('ap-item-link').first().click();
  await expect(page.getByTestId('download-artifact')).toBeVisible();
  const [main, title, actions] = [await box(page, 'main'), await box(page, 'h1'), await box(page, '.artifact-actions')];
  expect(main.width).toBeGreaterThan(1200);
  expect(actions.x).toBeGreaterThanOrEqual(title.x + title.width);
  expect(actions.y).toBeLessThan(title.y + title.height);
  expect(Math.abs(main.x + main.width - 20 - (actions.x + actions.width))).toBeLessThan(2);
  expect(actions.height).toBeLessThan(70); // one row
  await expect(page.getByTestId('ap-edit').locator('.action-label')).toBeVisible();

  // Little room: icons that keep their name.
  await page.setViewportSize({ width: 900, height: 900 });
  await expect(page.getByTestId('ap-edit').locator('.action-label')).toBeHidden();
  await expect(page.getByRole('link', { name: 'Edit', exact: true })).toHaveAttribute('title', 'Edit');

  // What the menu opens lies above everything, although the menu is gone.
  await page.getByTestId('artifact-more-toggle').click();
  await page.getByTestId('audit-open').click();
  await expect(page.getByTestId('artifact-more')).toHaveCount(0);
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeFocused();
  await dialog.getByTestId('modal-close').click();
  await expect(page.getByTestId('artifact-more-toggle')).toBeFocused();
});

test('a warning that stays does not cover the actions', async ({ page }) => {
  await page.goto('/#/profiles');
  await page.getByTestId('profile-upload-input').setInputFiles(file('../data/profile-minimal.json'));
  await page.getByTestId('profile-item').filter({ hasText: 'Web Application Baseline' }).getByRole('link').first().click();
  await expect(page.getByTestId('toast').first()).toBeVisible();
  await page.getByTestId('profile-edit').click({ timeout: 5000 });
  await expect(page.getByTestId('save-profile')).toBeVisible();
  await page.getByTestId('save-profile').click({ timeout: 5000 });
});

test('"Save" stays visible at the end of a long form, and hides nothing that has the focus', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 700 });
  await page.goto('/#/ssps');
  await page.getByTestId('ssp-item-link').first().click();
  await page.getByTestId('ssp-edit').click();
  await page.getByTestId('tab-control-implementation').click();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(page.getByTestId('save-ssp')).toBeInViewport({ ratio: 1 });
  const bar = await box(page, '.artifact-header-room');
  const top = await box(page, '.app-topbar');
  expect(bar.y).toBeLessThanOrEqual(top.y + top.height + 1);
  // Back up with the keyboard.
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Shift+Tab');
    const hidden = await page.evaluate((under) => {
      const at = document.activeElement!;
      return !at.closest('.artifact-header-room, .app-topbar, .sidebar, nav') && at !== document.body && at.getBoundingClientRect().bottom <= under;
    }, bar.y + bar.height);
    expect(hidden).toBe(false);
  }
});

test('assets are found without scrolling through all of them', async ({ page }) => {
  await expect(page.getByTestId('assets-row')).toHaveCount(25);
  await page.getByTestId('assets-search').fill('domänen');
  await expect(page.getByTestId('assets-row')).toHaveCount(1);
  await page.reload();
  await expect(page.getByTestId('assets-search')).toHaveValue('domänen');
  await page.getByTestId('assets-filter-reset').click();
  await page.getByTestId('assets-filter-responsible').selectOption({ label: 'nobody (7)' });
  await expect(page.getByTestId('assets-row')).toHaveCount(7);
  await page.getByTestId('tab-load').click();
  await expect(page.getByTestId('environment-save')).toBeVisible();
});

test('SSP groups are closed, and a search leads to an SSP', async ({ page }) => {
  await page.goto('/#/ssp-groups');
  await expect(page.getByTestId('ssp-group-row').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThan(1000);
  await page.getByTestId('ssp-groups-search').fill('controller');
  await page.getByTestId('ssp-group-ssp').click();
  await expect(page.getByTestId('ssp-detail')).toBeVisible();
});

test('who belongs to a group is edited on the page of the groups (ADR-0037 §3a)', async ({ page }) => {
  await page.goto('/#/ssp-groups');
  await page.getByTestId('ssp-group-edit').first().click();
  const members = page.getByTestId('ssp-group-members');
  await members.getByTestId('ssp-group-members-search').fill('controller');
  await members.getByRole('checkbox').first().click();
  await expect(members.getByTestId('ssp-group-members-change')).toContainText('1 SSP will change');
  const checked = await members.getByRole('checkbox').first().isChecked();
  await members.getByTestId('ssp-group-members-save').click();
  await expect(members.getByTestId('ssp-group-members-save')).toBeDisabled();
  await page.reload();
  await page.getByTestId('ssp-group-edit').first().click();
  await members.getByTestId('ssp-group-members-search').fill('controller');
  await expect(members.getByRole('checkbox').first()).toBeChecked({ checked });
});

test('the automation opens on "Connect"', async ({ page }) => {
  await page.goto('/#/settings?tab=automation');
  await expect(page.getByTestId('automation-code')).toBeVisible();
});

test('suggestions fill the practices, and the result comes as a dialog', async ({ page }) => {
  await page.goto('/#/bootstrap');
  await page.getByTestId('bootstrap-methodology-bsi').check();
  await page.getByTestId('bootstrap-catalog-select').selectOption({ index: 1 });
  await page.getByTestId('bootstrap-next').click();
  // The example has a role for all but this one; its catalog here has no control about services.
  await expect(page.getByTestId('resp-state')).toContainText('Without a role: REA.');
  await page.getByTestId('resp-suggest').click();
  await expect(page.locator('[data-practice="REA"]')).toContainText('Incident response');
  // As on a slow computer: what a run saved must not count as unsaved while the page reads it again (ADR-0096 §1).
  await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: 6 });
  await page.getByTestId('bootstrap-generate').click();
  await page.getByTestId('bootstrap-rerun-update').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByTestId('bootstrap-result')).toBeInViewport({ timeout: 30_000 });
  await expect(dialog.getByTestId('bootstrap-warnings')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await page.getByTestId('bootstrap-result-open').click();
  await dialog.getByRole('link', { name: 'View SSPs' }).click();
  await expect(page).toHaveURL(/#\/ssps/);
});

for (const theme of ['light', 'dark'])
  for (const width of [390, 800, 1920])
    test(`nothing is wider than the window at ${width} px, ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
      for (const path of ['assets', 'assets?tab=load', 'ssp-groups', 'settings?tab=automation']) {
        await page.goto(`/#/${path}`);
        await expect(page.locator('h1')).toBeVisible();
        expect(await sideways(page), path).toBeLessThanOrEqual(0);
      }
      for (const [path, item] of [['ssps', 'ssp'], ['poams', 'poam'], ['catalogs', 'catalog']]) {
        await page.goto(`/#/${path}`);
        await page.getByTestId(`${item}-item-link`).first().click();
        await page.getByTestId('download-artifact').waitFor();
        expect(await sideways(page), path).toBeLessThanOrEqual(0);
        const menu = page.getByTestId('artifact-more-toggle');
        if ((await menu.count()) > 0) {
          await menu.click();
          await expect(page.getByTestId('artifact-more')).toBeInViewport({ ratio: 1 });
          expect(await sideways(page), `${path} menu`).toBeLessThanOrEqual(0);
        }
      }
    });
