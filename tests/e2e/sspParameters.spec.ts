/**
 * E2E: an SSP by-component sets a param the profile leaves open (ADR-0051 §6/§8). Upload the
 * catalog, a profile without set-parameters and an SSP on it; in the editor the by-component fills
 * the param; after saving, the read page shows that value in the by-component's statement.
 * Decision IDs: ADR-0051, ADR-0047. Covers TEST-SSPPARAM-E2E-01 (feature_registry CTRL-001).
 */
import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const data = (f: string) => fileURLToPath(new URL(`../data/${f}`, import.meta.url));

test('a by-component value reaches the SSP read page', async ({ page }) => {
  await page.goto('/#/catalogs');
  await page.getByTestId('catalog-upload-input').setInputFiles(data('catalog-minimal.json'));
  await expect(page.getByTestId('catalog-item')).toHaveCount(1);
  await page.goto('/#/profiles');
  await page.getByTestId('profile-upload-input').setInputFiles(data('profile-kernel-open.json'));
  await expect(page.getByTestId('profile-item')).toHaveCount(1);
  await page.goto('/#/ssps');
  await page.getByTestId('ssp-upload-input').setInputFiles(data('ssp-on-open-profile.json'));
  await page.getByTestId('ssp-item').getByText('SSP on the open profile').click();

  await page.getByTestId('ssp-edit').click();
  await page.getByTestId('tab-control-implementation').click();
  await page.getByTestId('ir-summary').click();
  await page.getByTestId('bc-param-text').fill('dem IT-Betrieb');
  await expect(page.getByTestId('bc-statement')).toContainText('dem IT-Betrieb');
  await page.getByTestId('save-ssp').click();

  await expect(page.getByTestId('ssp-detail')).toBeVisible();
  await page.getByTestId('tab-control-implementation').click();
  await expect(page.getByTestId('ssp-by-component-statement')).toContainText('dem IT-Betrieb');
});

test.afterEach(async ({ page }) => {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('talos');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
});
