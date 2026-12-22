/**
 * E2E: BSI's version strategies (ADR-0072) — a new profile has a timestamp version; switched to autosemver
 * its number grows with each save; the setting changes what the next new document starts with.
 * Decision IDs: ADR-0001, ADR-0072. Covers TEST-DOCVER-E2E-01.
 */
import { test, expect, type Page } from '@playwright/test';
import { useEnglishUi } from './i18nHelpers';

const version = (page: Page) => page.getByTestId('md-version');

async function edit(page: Page): Promise<void> {
  await expect(page.getByTestId('profile-detail')).toBeVisible();
  await page.goto(`${page.url().split('?')[0]}/edit`);
  await expect(version(page)).toBeVisible();
}

test('version strategies: timestamp by default, autosemver per document and as a setting', async ({ page }) => {
  await page.goto('/#/profiles/new');
  await useEnglishUi(page);
  await page.getByTestId('md-title').fill('Versioned');
  await expect(page.getByTestId('md-version-strategy')).toHaveValue('timestamp');
  await page.getByTestId('save-profile').click();
  await edit(page);
  await expect(version(page)).toHaveValue(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);

  await page.getByTestId('md-version-strategy').selectOption('autosemver');
  await expect(version(page)).toHaveValue('autosemver-1.0.0');
  await page.getByTestId('save-profile').click();
  await expect(page.getByTestId('metadata-version')).toHaveText('autosemver-1.0.0');
  await edit(page);
  await page.getByTestId('md-title').fill('Versioned again');
  await page.getByTestId('save-profile').click();
  await expect(page.getByTestId('metadata-version')).toHaveText('autosemver-1.0.1');

  await page.goto('/#/settings');
  await page.getByTestId('settings-versioning').selectOption('manual');
  await page.goto('/#/ssps/new');
  await expect(page.getByTestId('md-version-strategy')).toHaveValue('manual');
  await expect(version(page)).toHaveValue('1.0.0');
  await expect(version(page)).toBeEditable();
});

test.afterEach(async ({ page }) => {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('talos');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
});
