/**
 * E2E: the organization as a drawing (ADR-0091): from the example to what depends on a server, to its SSP and back.
 * Decision IDs: ADR-0001, ADR-0091. Covers TEST-ARCH-E2E-01.
 */
import { expect, test } from '@playwright/test';
import { useEnglishUi } from './i18nHelpers';

test('explore the example', async ({ page }) => {
  await page.route(/raw\.githubusercontent\.com/, (r) => r.abort());
  await page.goto('/#/assets');
  await useEnglishUi(page);
  await page.getByTestId('assets-load-example').click();
  await expect(page.getByTestId('assets-count')).toContainText('97');
  await page.getByTestId('assets-architecture').click();
  await expect(page.getByTestId('arch-site')).toHaveCount(3);

  await page.getByTestId('arch-search').fill('S007');
  await page.locator('[data-testid=arch-asset][data-state=found]').first().click();
  await page.getByTestId('arch-search').fill('');
  await expect(page).toHaveURL(/asset=S007/);
  await expect(page.locator('[data-asset=A010]').first()).toHaveAttribute('data-state', 'dependent');
  await expect(page.locator('.arch-line--bright')).toHaveCount(1);

  await page.getByTestId('arch-panel').getByRole('button', { name: 'Domänen-Controller' }).click();
  await page.getByTestId('arch-panel').getByRole('link', { name: /SSP/ }).click();
  await expect(page.getByTestId('ssp-detail')).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId('arch-panel')).toContainText('Domänen-Controller');
});

test('fits a phone', async ({ page }) => {
  await page.route(/raw\.githubusercontent\.com/, (r) => r.abort());
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/#/assets');
  await page.getByTestId('assets-load-example').click();
  await expect(page.getByTestId('assets-count')).toContainText('97');
  await page.goto('/#/architecture?asset=S001');
  await expect(page.getByTestId('arch-panel')).toBeVisible();
  await expect(page.locator('[data-asset=S001]').first()).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
