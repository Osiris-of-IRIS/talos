/**
 * E2E: user settings module (ADR-0041) in a real browser — set creator, toggle the this-system
 * setting, change theme and language (live, no reload), download the settings file, clear site
 * data, upload the file and get everything back; a malformed file is refused with a localized
 * error. New SSPs get the this-system component only while the setting is on.
 * Decision IDs: ADR-0001, ADR-0041, ADR-0033, ADR-0023.
 * Covers TEST-USET-04.
 */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

async function clearSiteData(page: Page): Promise<void> {
  await page.evaluate(async () => {
    localStorage.clear();
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('talos');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
}

/** The persisted `ssp.seedThisSystemComponent` (IndexedDB `settings` row). */
function storedSeedSetting(page: Page): Promise<unknown> {
  return page.evaluate(
    () =>
      new Promise((resolve) => {
        const open = indexedDB.open('talos');
        open.onsuccess = () => {
          const get = open.result.transaction('settings').objectStore('settings').get('app');
          get.onsuccess = () => {
            resolve((get.result as { ssp?: { seedThisSystemComponent?: boolean } } | undefined)?.ssp?.seedThisSystemComponent);
            open.result.close();
          };
        };
      }),
  );
}

test('settings: change live, download, clear site data, upload restores everything', async ({ page }) => {
  await page.goto('/#/settings');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Einstellungen');

  await page.getByTestId('settings-language').selectOption('en');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Settings');
  await page.getByTestId('settings-theme').selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByTestId('settings-ssp-this-system').uncheck();
  // Assessment currency (ADR-0060): any whole number through "other …"
  await page.getByTestId('settings-assessment-months-select').selectOption('other');
  await page.getByTestId('settings-assessment-months-input').fill('18');
  await page.getByTestId('settings-creator-name').fill('Jane Doe');
  await page.getByTestId('settings-creator-email').fill('jane@example.org');
  await page.getByTestId('settings-save').click();
  await expect(page.getByTestId('settings-creator-uuid')).not.toHaveValue('');
  const uuid = await page.getByTestId('settings-creator-uuid').inputValue();

  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('settings-download').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^talos-settings-\d{4}-\d{2}-\d{2}\.json$/);
  const file = (await download.path())!;
  expect(JSON.parse(readFileSync(file, 'utf-8'))).toMatchObject({
    format: 'talos-user-settings',
    version: 1,
    language: 'en',
    theme: 'dark',
    creator: { name: 'Jane Doe', email: 'jane@example.org', uuid },
    ssp: { seedThisSystemComponent: false },
    assessment: { currentForMonths: 18 },
    expert: { showOscalDetails: false },
  });

  await clearSiteData(page);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Einstellungen');
  await expect(page.getByTestId('settings-creator-name')).toHaveValue('');
  await expect(page.getByTestId('settings-ssp-this-system')).toBeChecked();

  await page.getByTestId('settings-upload-input').setInputFiles(file);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Settings');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByTestId('settings-creator-name')).toHaveValue('Jane Doe');
  await expect(page.getByTestId('settings-creator-uuid')).toHaveValue(uuid);
  await expect(page.getByTestId('settings-ssp-this-system')).not.toBeChecked();
  await expect(page.getByTestId('settings-assessment-months-input')).toHaveValue('18');

  // Survives a reload (persisted, not just applied).
  await page.reload();
  await expect(page.getByTestId('settings-creator-email')).toHaveValue('jane@example.org');
});

test('a malformed settings file is refused with a localized error; nothing changes', async ({ page }) => {
  await page.goto('/#/settings');
  await page.getByTestId('settings-upload-input').setInputFiles({
    name: 'broken.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{ "format": "talos-user-settings", "version": 1, '),
  });
  await expect(page.getByTestId('settings-upload-error')).toHaveText('Die Datei ist kein gültiges JSON.');
  await expect(page.getByTestId('settings-language')).toHaveValue('de');
});

test('new SSPs get the this-system component only while the setting is on', async ({ page }) => {
  await page.goto('/#/ssps/new?tab=implementation');
  await expect(page.getByTestId('si-component-this-system')).toBeVisible();

  await page.goto('/#/settings');
  await page.getByTestId('settings-ssp-this-system').uncheck();
  await expect.poll(() => storedSeedSetting(page)).toBe(false);
  // In-app navigation (no reload), as a user would continue.
  await page.evaluate(() => {
    window.location.hash = '#/ssps/new?tab=implementation';
  });
  await expect(page.getByTestId('ssp-editor')).toBeVisible();
  await page.waitForTimeout(500); // the seeding effect would have run by now
  await expect(page.getByTestId('si-component-this-system')).toHaveCount(0);
});

test.afterEach(async ({ page }) => {
  await clearSiteData(page);
});
