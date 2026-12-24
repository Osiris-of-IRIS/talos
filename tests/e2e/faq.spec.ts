/** E2E: from the hint at the download to its answer, and the search (ADR-0093). Decision IDs: ADR-0001, ADR-0093. Covers TEST-FAQ-E2E-01. */
import { expect, test } from '@playwright/test';
import { useEnglishUi } from './i18nHelpers';

test('a hint leads to its answer; the search finds others', async ({ page }) => {
  await page.goto('/#/settings?tab=automation&section=connect');
  await useEnglishUi(page);
  await page.getByTestId('faq-hint-companion-safe').click();
  await expect(page.getByText('it cannot be reached from the network')).toBeInViewport();
  await page.reload();
  await expect(page.getByText('it cannot be reached from the network')).toBeInViewport();
  await page.goto('/#/');
  // From the sidebar: the results lie over the navigation and do not push it down.
  const firstLink = page.getByTestId('sidebar-nav').getByRole('link').first();
  const before = await firstLink.boundingBox();
  await page.getByTestId('global-search-input').fill('companion safe');
  await expect(page.getByTestId('faq-result')).toHaveText(/Is the companion safe\?/);
  expect(await firstLink.boundingBox()).toEqual(before);
  await page.getByTestId('faq-result').click();
  await expect(page).toHaveURL(/question=companion-safe/);
  await page.getByTestId('faq-link').click();
  await page.getByTestId('faq-search').fill('backup');
  await expect(page.getByTestId('faq-entry')).toHaveCount(1);
  await page.getByTestId('faq-question').click();
  await expect(page.getByTestId('faq-entry')).toContainText('ZIP file');
  await useEnglishUi(page);
  await page.getByTestId('language-switcher').selectOption('de');
  await page.getByTestId('faq-search').fill('sicherung');
  await expect(page.getByTestId('faq-question')).toHaveText('Wann können meine Daten verloren gehen?');
});
