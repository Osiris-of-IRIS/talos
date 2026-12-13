/**
 * E2E: a profile's set-parameter and alter reach the SSP (ADR-0050). Upload the catalog, a profile
 * that sets a param and adds a part, and an SSP importing that profile; the SSP's control text shows
 * the profile value, and the profile's Modify tab marks the added part.
 * Decision IDs: ADR-0050, ADR-0047. Covers TEST-MODIFY-E2E-01 (feature_registry CTRL-001).
 */
import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const data = (f: string) => fileURLToPath(new URL(`../data/${f}`, import.meta.url));

test('profile tailoring shows in the SSP and on the Modify tab', async ({ page }) => {
  await page.goto('/#/catalogs');
  await page.getByTestId('catalog-upload-input').setInputFiles(data('catalog-minimal.json'));
  await expect(page.getByTestId('catalog-item')).toHaveCount(1);

  await page.goto('/#/profiles');
  await page.getByTestId('profile-upload-input').setInputFiles(data('profile-tailored.json'));
  await expect(page.getByTestId('profile-item')).toHaveCount(1);

  await page.goto('/#/ssps');
  await page.getByTestId('ssp-upload-input').setInputFiles(data('ssp-on-tailored-profile.json'));
  await page.getByTestId('ssp-item').getByText('SSP on the tailored profile').click();
  await page.getByTestId('tab-control-implementation').click();
  await expect(page.getByTestId('ssp-requirement')).toContainText(
    'der Informationssicherheitsbeauftragten',
  );

  await page.goto('/#/profiles');
  await page.getByTestId('profile-item').getByText('Tailored Kernel Profile').click();
  await page.getByTestId('tab-modify').click();
  await page.getByTestId('modify-control-toggle').click();
  await expect(page.getByTestId('modify-part-added')).toHaveCount(1);
  await expect(page.getByTestId('modify-tailored-parts')).toContainText(
    'Zusatzhinweis aus dem Profil.',
  );
});

test.afterEach(async ({ page }) => {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('talos');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
});
