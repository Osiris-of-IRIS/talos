/**
 * E2E: one entry per OSCAL document (ADR-0043). Adopting the same library catalog twice and
 * uploading the same file twice leave one catalog; uploading another version opens the dialog, and
 * "update" keeps the catalog's id so a profile referencing it still resolves (now to the new
 * controls). The BSI library is served from a fixture (offline, like the other library e2e paths).
 * Decision IDs: ADR-0043, ADR-0005, ADR-0001.
 * Covers TEST-IDENT-04.
 */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { blockBsiRules } from './bsiRulesHelpers';
import { useEnglishUi } from './i18nHelpers';
import { libraryRawUrl } from '../../src/config';

const fixture = (name: string) =>
  fileURLToPath(new URL(`../data/identity/${name}`, import.meta.url));
const GS_PATH = 'control_layer/Grundschutz++/Grundschutz++-resolved_catalog.json';
// A Grundschutz++-shaped library body: the verbatim excerpt plus the document-id live GS++ carries.
const gsExcerpt = JSON.parse(
  readFileSync(
    fileURLToPath(new URL('../data/bsi/grundschutz-plusplus-excerpt.json', import.meta.url)),
    'utf8',
  ),
);
gsExcerpt.catalog.metadata['document-ids'] = [
  {
    scheme: 'https://www.ietf.org/rfc/rfc9562',
    identifier: 'ebe77c16-3ddc-42ce-8d53-eff5b6e23334',
  },
];

test.beforeEach(({ page }) => blockBsiRules(page));

test.afterEach(async ({ page }) => {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('talos');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
});

test('adopting Grundschutz++ twice leaves one catalog', async ({ page }) => {
  await page.route(libraryRawUrl(GS_PATH), (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(gsExcerpt),
    }),
  );
  await page.goto('/#/library');
  await useEnglishUi(page);
  const adopt = page.getByRole('button', { name: 'Adopt Grundschutz++', exact: false }).first();
  await adopt.click();
  await expect(
    page.getByTestId('toast').filter({ hasText: 'Grundschutz++' }).first(),
  ).toBeVisible();
  await expect(adopt).toBeEnabled();
  await adopt.click();
  await expect(page.getByTestId('toast').filter({ hasText: 'is already loaded' })).toBeVisible();

  await page.goto('/#/catalogs');
  await expect(page.getByTestId('catalog-item')).toHaveCount(1);
});

test('uploading the same file twice leaves one catalog', async ({ page }) => {
  await page.goto('/#/catalogs');
  await useEnglishUi(page);
  const input = page.getByTestId('catalog-upload-input');
  await input.setInputFiles(fixture('alpha-v1.json'));
  await expect(page.getByTestId('catalog-item')).toHaveCount(1);
  // The page clears the input once the import has finished; the same file again is then a change.
  await expect(input).toHaveValue('');
  await input.setInputFiles(fixture('alpha-v1.json'));
  await expect(page.getByTestId('toast').filter({ hasText: 'is already loaded' })).toBeVisible();
  await expect(page.getByTestId('catalog-item')).toHaveCount(1);
});

test('a new version: dialog → update in place keeps the id; the referencing profile still resolves', async ({
  page,
}) => {
  await page.goto('/#/catalogs');
  await useEnglishUi(page);
  await page.getByTestId('catalog-upload-input').setInputFiles(fixture('alpha-v1.json'));
  await expect(page.getByTestId('catalog-item')).toHaveCount(1);

  await page.goto('/#/profiles');
  await page
    .getByTestId('profile-upload-input')
    .setInputFiles(fixture('profile-referencing-alpha.json'));
  await page
    .getByTestId('profile-item')
    .getByRole('link', { name: 'Profile On Identity Alpha' })
    .click();
  await page.getByTestId('tab-imports').click(); // ADR-0047
  await expect(
    page.getByTestId('profile-detail-import').getByRole('link', { name: 'Identity Alpha' }),
  ).toBeVisible();
  await expect(page.getByTestId('profile-detail-include-control')).toHaveCount(1);

  await page.goto('/#/catalogs');
  await page.getByTestId('catalog-upload-input').setInputFiles(fixture('alpha-v2.json'));
  const dialog = page.getByTestId('identity-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId('identity-dialog-existing')).toContainText('1.0.0');
  await expect(dialog.getByTestId('identity-dialog-incoming')).toContainText('2.0.0');
  await expect(dialog.getByTestId('identity-update')).toBeFocused();
  await dialog.getByTestId('identity-update').click();
  await expect(
    page.getByTestId('toast').filter({ hasText: 'was updated to version 2.0.0' }),
  ).toBeVisible();
  await expect(page.getByTestId('catalog-item')).toHaveCount(1);

  const uuids = await page.evaluate(
    () =>
      new Promise<string[]>((resolve, reject) => {
        const open = indexedDB.open('talos');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const req = open.result.transaction('catalogs').objectStore('catalogs').getAllKeys();
          req.onsuccess = () => {
            resolve(req.result.map(String));
            open.result.close();
          };
        };
      }),
  );
  expect(uuids).toEqual(['a1000000-0000-4000-8000-000000000001']);

  await page.goto('/#/profiles');
  await page
    .getByTestId('profile-item')
    .getByRole('link', { name: 'Profile On Identity Alpha' })
    .click();
  await page.getByTestId('tab-imports').click(); // ADR-0047
  await expect(page.getByTestId('profile-detail-import-unresolved')).toHaveCount(0);
  await expect(page.getByTestId('profile-detail-include-control')).toHaveCount(2);
});
