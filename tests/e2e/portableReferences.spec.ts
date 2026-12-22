/**
 * E2E: portable references (ADR-0054). A profile shaped like BSI's own (import resource with a
 * relative rlink and the catalog's document-id) resolves against an uploaded catalog with that
 * document-id; a dangling import is resolved by hand in the "Resolve reference" dialog and stays
 * resolved after a reload. Follows the E2E convention in docs/testing.md.
 * Decision IDs: ADR-0054, ADR-0064, ADR-0032 (feature PROF-001).
 * Covers TEST-REF-06.
 */
import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { useEnglishUi } from './i18nHelpers';

const fixture = (name: string) => fileURLToPath(new URL(`../data/refs/${name}`, import.meta.url));

test('a BSI-shaped profile resolves by document-id; a dangling import is resolved by hand', async ({ page }) => {
  await page.goto('/#/catalogs');
  await useEnglishUi(page);
  await page.getByTestId('catalog-upload-input').setInputFiles(fixture('catalog-kernel-mini.json'));
  await expect(page.getByTestId('catalog-item')).toHaveCount(1);

  await page.goto('/#/profiles');
  await page.getByTestId('profile-upload-input').setInputFiles(fixture('profile-bsi-shaped.json'));
  await page.getByTestId('profile-upload-input').setInputFiles(fixture('profile-dangling.json'));
  await expect(page.getByTestId('profile-item')).toHaveCount(2);

  // BSI-shaped: resolved without any user action.
  await page.getByText('Lieferkettensicherheit (BSI-shaped)').click();
  await expect(page.getByTestId('profile-detail')).toBeVisible();
  await page.getByTestId('tab-imports').click();
  await expect(page.getByTestId('profile-detail-import')).toContainText('BSI Stand der Technik Kernel (mini)');
  await expect(page.getByTestId('profile-detail-unresolved-banner')).toHaveCount(0);
  await expect(page.getByTestId('profile-detail-include-control')).toContainText('ASST.2.3');

  // Dangling: resolve by picking the catalog.
  await page.goto('/#/profiles');
  await page.getByText('Profile with a dangling import').click();
  await expect(page.getByTestId('profile-detail-unresolved-banner')).toBeVisible();
  await page.getByTestId('tab-imports').click();
  await page.getByTestId('profile-detail-import-resolve').click();
  await expect(page.getByTestId('resolve-ref-summary')).toContainText('A catalog from elsewhere');
  // The picker lists the workspace first, then the BSI library, and searches (ADR-0064 §3).
  await page.getByTestId('resolve-ref-pick-search').fill('kernel');
  const options = page.getByTestId('resolve-ref-pick').getByRole('listitem');
  await expect(options.first()).toHaveAttribute('data-origin', 'workspace');
  await options.first().getByRole('button').click();
  await expect(page.getByTestId('profile-detail-unresolved-banner')).toHaveCount(0);

  await page.reload();
  await page.getByTestId('tab-imports').click();
  await expect(page.getByTestId('profile-detail-import')).toContainText('BSI Stand der Technik Kernel (mini)');
  await expect(page.getByTestId('profile-detail-unresolved-banner')).toHaveCount(0);
});

test.afterEach(async ({ page }) => {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('talos');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
});
