/**
 * E2E: the dashboard in tabs (ADR-0115). With the example every tab fits a window of 1280 × 800 without scrolling, in both languages and
 * themes; a field of the matrix tells its risks and opens them in the register; the pages fit a phone. Decision IDs: ADR-0001, ADR-0115.
 * Covers TEST-DASH-14.
 */
import { expect, test, type Page } from '@playwright/test';
import { useEnglishUi } from './i18nHelpers';

const TABS = ['overview', 'risks', 'implementation', 'assessments', 'standards'];
const THREATS = `ID,Begriff,Definition,uuid\n${Array.from({ length: 47 }, (_, i) => `G 0.${i + 1},Eine Gefährdung mit einem recht langen Namen ${i + 1},x,u${i}`).join('\n')}\n`;

test.beforeEach(async ({ page }) => {
  await page.route('https://raw.githubusercontent.com/**', (route) => (route.request().url().endsWith('basethreats.csv') ? route.fulfill({ status: 200, body: THREATS }) : route.fulfill({ status: 404, body: '' })));
});
async function example(page: Page): Promise<void> {
  await page.goto('/#/assets');
  await page.getByTestId('assets-load-example').click();
  await expect(page.getByTestId('assets-count')).toBeVisible({ timeout: 20_000 });
}
const over = (page: Page, side: 'Width' | 'Height') => page.evaluate((s) => document.documentElement[`scroll${s}`] - document.documentElement[`client${s}`], side);

test('no tab needs scrolling in a window of 1280 × 800', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await example(page);
  for (const language of ['de', 'en']) {
    await page.goto('/#/dashboard');
    await page.getByTestId('language-switcher').selectOption(language);
    // Fonts differ between systems: a wide one, which the CI has as well.
    await page.addStyleTag({ content: '* { font-family: "DejaVu Sans", Verdana, sans-serif !important; }' });
    for (const tab of TABS) {
      await page.getByTestId(`tab-${tab}`).click();
      await expect.poll(() => over(page, 'Height'), `${language} ${tab}`).toBeLessThanOrEqual(0);
    }
  }
});

test('a field of the matrix tells its risks and opens them in the register', async ({ page }) => {
  await example(page);
  await useEnglishUi(page);
  await page.goto('/#/dashboard?tab=risks');
  await page.getByTestId('matrix-when-after').click();
  const field = page.getByTestId('matrix-limited-rare');
  await field.hover();
  await expect(page.getByRole('tooltip')).toContainText('Feuer in der Fertigung');
  const box = (await page.getByRole('tooltip').boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(1280);
  await field.click();
  await expect(page.getByTestId('register-row')).toHaveCount(2);
  await page.goBack();
  await expect(page.getByTestId('tab-risks')).toHaveAttribute('aria-selected', 'true');
});

test('the tabs fit a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await example(page);
  for (const tab of [...TABS, 'implementation&view=threats']) {
    await page.goto(`/#/dashboard?tab=${tab}`);
    // Without the library there is no mapping: then the tab says how to get one.
    await expect(page.locator('[role=tabpanel]:not([hidden])')).toBeVisible();
    await expect.poll(() => over(page, 'Width'), tab).toBeLessThanOrEqual(0);
  }
});
