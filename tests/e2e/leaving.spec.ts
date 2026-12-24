/**
 * E2E: leaving a page (ADR-0096) in a real browser. "Back", links and closing the tab ask before input is lost; the keyboard focus
 * goes to the heading of a new page and returns with "back". And every field on the main pages has a name (ADR-0082).
 * Decision IDs: ADR-0001, ADR-0096, ADR-0082. Covers TEST-LEAVE-E2E-01, TEST-FIELD-E2E-01.
 */
import { expect, test, type Page } from '@playwright/test';
import { useEnglishUi as inEnglish } from './i18nHelpers';

const DETAIL = /#\/profiles\/[0-9a-f-]{36}$/;
async function storeProfile(page: Page, title: string) {
  await page.goto('/#/profiles');
  await inEnglish(page);
  await page.goto('/#/profiles/new');
  await page.getByTestId('md-title').fill(title);
  await page.getByTestId('save-profile').click();
  await expect(page).toHaveURL(DETAIL);
}

test('asks before input is lost: "back" and reloading the tab', async ({ page }) => {
  await page.goto('/#/profiles');
  await inEnglish(page);
  // By a link: the router cannot stop the way back from an address that was typed.
  await page.locator('main a[href="#/profiles/new"]').click();
  await page.getByTestId('md-title').fill('Mine');
  await page.goBack();
  const dialog = page.getByTestId('leave-dialog');
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId('leave-stay')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/#\/profiles\/new$/);
  await expect(page.getByTestId('md-title')).toHaveValue('Mine');

  const asked = page.waitForEvent('dialog');
  await page.evaluate(() => void setTimeout(() => window.location.reload()));
  const question = await asked;
  expect(question.type()).toBe('beforeunload');
  await question.dismiss();
  await expect(page.getByTestId('md-title')).toHaveValue('Mine');

  await page.goBack();
  await page.getByTestId('leave-go').click();
  await expect(page).toHaveURL(/#\/profiles$/);
});

test('a stored document: looking around asks nothing, a change does', async ({ page }) => {
  await storeProfile(page, 'Stored');
  await page.goto(`${page.url()}/edit`);
  await expect(page.getByTestId('md-title')).toHaveValue('Stored');
  await page.getByTestId('tab-imports').click();
  await page.locator('main').getByRole('link').first().click();
  await expect(page.getByTestId('md-title')).toHaveCount(0);
  await page.goBack();
  await page.getByTestId('tab-metadata').click();
  await page.getByTestId('md-title').fill('Changed');
  await page.locator('main').getByRole('link').first().click();
  await expect(page.getByTestId('leave-dialog')).toBeVisible();
});

test('the keyboard focus: to the heading of a new page and back to the link; a click moves nothing', async ({ page }) => {
  await storeProfile(page, 'Read me');
  await page.goto('/#/profiles');
  const link = page.locator('main').getByRole('link', { name: 'Read me' }).first();
  const heading = page.getByRole('heading', { level: 1 });
  await link.focus();
  await page.keyboard.press('Enter');
  await expect(heading).toContainText('Read me');
  await expect(heading).toBeFocused();
  await page.goBack();
  await expect(link).toBeFocused();

  await link.click();
  await expect(heading).toContainText('Read me');
  await page.waitForTimeout(600);
  await expect(heading).not.toBeFocused();
});

const PAGES = [
  ...['/profiles/new', '/profiles/assistant', '/component-definitions/new', '/component-definitions/assistant', '/ssps/new'],
  ...['/assessment-plans/assistant', '/bootstrap', '/assets', '/ssp-groups', '/library', '/catalogs', '/settings', '/faq'],
];
test('every field has a name, on every tab of the main pages', async ({ page }) => {
  await page.goto('/');
  await inEnglish(page);
  let fields = 0;
  for (const path of PAGES) {
    await page.goto(`/#${path}`);
    await expect(page.locator('main h1').first(), path).toBeVisible();
    const tabs = page.getByRole('tab');
    for (let i = 0; i < Math.max(1, await tabs.count()); i++) {
      if ((await tabs.count()) > 0) await tabs.nth(i).click();
      for (const field of await page.locator('main').locator('input:visible, select:visible, textarea:visible').all()) {
        await expect(field, `${path}, tab ${i}: ${await field.evaluate((e) => e.outerHTML.slice(0, 160))}`).toHaveAccessibleName(/\S/);
        fields++;
      }
    }
  }
  expect(fields).toBeGreaterThan(50);
});
