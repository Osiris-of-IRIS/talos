/**
 * E2E: component-definition major flow — upload → list → detail → download; the assistant names what is missing and creates
 * a complete document (ADR-0086).
 * Decision IDs: ADR-0001, ADR-0004 (feature IMPL-001, TEST-CDEF-02).
 */
import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { useEnglishUi } from './i18nHelpers';

const fixture = fileURLToPath(
  new URL('../data/component-definition-minimal.json', import.meta.url),
);
const catalog = fileURLToPath(new URL('../data/catalog-minimal.json', import.meta.url));

test('upload a component-definition, see it listed, open its detail', async ({ page }) => {
  await page.goto('/#/component-definitions');

  // Empty state first.
  await expect(page.getByTestId('compdef-empty')).toBeVisible();

  // Upload the OSCAL file.
  await page.getByTestId('compdef-upload-input').setInputFiles(fixture);

  // It appears in the list.
  const item = page.getByTestId('compdef-item');
  await expect(item).toHaveCount(1);
  await expect(item.getByText('Passwortrichtlinie')).toBeVisible();

  // Open the detail and verify content rendered from OSCAL.
  await item.getByText('Passwortrichtlinie').click();
  await expect(page.getByTestId('compdef-detail')).toBeVisible();
  await page.getByTestId('tab-components').click(); // ADR-0047
  await expect(page.getByText('Password Policy')).toBeVisible();

  // Components are collapsed by default (item 3) — expand to see requirements.
  await page.getByTestId('compdef-component-summary').click();
  await expect(page.getByTestId('compdef-requirement')).toContainText('IA-5');
});

test('the assistant says what is missing until the component-definition is complete', async ({ page }) => {
  await page.goto('/#/catalogs');
  await useEnglishUi(page);
  await page.getByTestId('catalog-upload-input').setInputFiles(catalog);
  await expect(page.getByTestId('catalog-item')).toHaveCount(1);
  await page.goto('/#/component-definitions/assistant');
  const missing = page.getByTestId('cdefa-missing');
  await expect(missing).toContainText('Component title, Description, Remarks, Source');
  await expect(page.getByTestId('cdefa-no-creator')).toBeVisible();
  await page.getByTestId('cdefa-component-title').fill('Firewall');
  await page.getByTestId('cdefa-component-description-textarea').fill('A perimeter firewall.');
  await page.getByTestId('cdefa-remarks-textarea').fill('For all sites.');
  await expect(missing).toHaveText(/: Source$/);
  await expect(page.getByTestId('cdefa-create')).toBeDisabled();
  await page.getByTestId('cdefa-source-picker-input').fill('BSI');
  await page.getByTestId('es-result').first().click();
  await expect(missing).toHaveCount(0);
  await page.getByTestId('cdefa-create').click();
  await expect(page.getByTestId('compdef-detail')).toBeVisible();
  await expect(page.getByText('For all sites.')).toBeVisible();
});

test('landing page links to component-definitions', async ({ page }) => {
  await page.goto('/');
  await useEnglishUi(page);
  // Scoped to <main>: the persistent sidebar (ADR-0029) also links here, by the same text.
  await page.locator('main').getByRole('link', { name: /Component-definitions/ }).click();
  await expect(page).toHaveURL(/#\/component-definitions/);
  await expect(page.getByRole('heading', { name: /Component-definitions/ })).toBeVisible();
});

test.afterEach(async ({ page }) => {
  // Keep tests isolated: clear IndexedDB between runs.
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('talos');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
});
