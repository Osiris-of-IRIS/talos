/**
 * E2E: updating a loaded catalog (ADR-0055). The version dialog previews the changes; afterwards the
 * SSP shows the removed control greyed out as "No longer a requirement" with its last known text, and
 * what the user wrote for it can still be edited and saved.
 * Decision IDs: ADR-0055, ADR-0043, ADR-0001.
 * Covers TEST-UPDATE-04.
 */
import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { useEnglishUi } from './i18nHelpers';

const fixture = (name: string) => fileURLToPath(new URL(`../data/updates/${name}`, import.meta.url));
const SSP = 'e4000000-0000-4000-8000-000000000001';

test.afterEach(async ({ page }) => {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('talos');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
});

test('a removed control stays on the SSP, greyed out and editable', async ({ page }) => {
  await page.goto('/#/catalogs');
  await useEnglishUi(page);
  await page.getByTestId('catalog-upload-input').setInputFiles(fixture('catalog-v1.json'));
  await expect(page.getByTestId('catalog-item')).toHaveCount(1);
  await page.goto('/#/profiles');
  await page.getByTestId('profile-upload-input').setInputFiles(fixture('profile.json'));
  await expect(page.getByTestId('profile-item')).toHaveCount(1);
  await page.goto('/#/ssps');
  await page.getByTestId('ssp-upload-input').setInputFiles(fixture('ssp.json'));
  await expect(page.getByTestId('ssp-item')).toHaveCount(1);

  await page.goto('/#/catalogs');
  await page.getByTestId('catalog-upload-input').setInputFiles(fixture('catalog-v2.json'));
  const preview = page.getByTestId('update-preview');
  await expect(preview.getByTestId('update-preview-ssps')).toContainText('Update Sample System: 1 removed, 1 withdrawn');
  await preview.getByTestId('update-preview-removed').locator('summary').click();
  await expect(preview.getByText('UPD.2 Lock the server room')).toBeVisible();
  await page.getByTestId('identity-update').click();
  await expect(page.getByTestId('toast').filter({ hasText: 'no longer contains: 1' })).toBeVisible();

  await page.goto(`/#/ssps/${SSP}?tab=control-implementation`);
  const removed = page.locator('[data-testid="ssp-requirement"][data-requirement-state="removed"]');
  await expect(removed).toHaveCount(1);
  await expect(removed).toContainText('UPD.2 Lock the server room');
  await expect(removed).toContainText('No longer a requirement');
  // Greyed exactly like the withdrawn one, unlike a current requirement.
  const colour = (state: string, selector: string) =>
    page
      .locator(`[data-requirement-state="${state}"]`)
      .first()
      .locator(selector)
      .first()
      .evaluate((el) => getComputedStyle(el).color);
  const headline = '.control-headline';
  expect(await colour('removed', headline)).toBe(await colour('withdrawn', headline));
  expect(await colour('removed', headline)).not.toBe(await colour('required', headline));
  expect(await colour('removed', '.statement p')).toBe(await colour('removed', headline));

  await page.goto(`/#/ssps/${SSP}/edit?tab=control-implementation`);
  const row = page.locator('[data-testid="ir-row"][data-requirement-state="removed"]');
  await row.getByTestId('ir-summary').click();
  await row.getByTestId('bc-description-textarea').fill('Kept for the next audit.');
  await page.getByTestId('save-ssp').click();
  await page.goto(`/#/ssps/${SSP}?tab=control-implementation`);
  await expect(removed).toContainText('Kept for the next audit.');
});
