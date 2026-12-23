/**
 * E2E (v0.24.0): BSI's taxonomy on a catalog under the real CSP, scope fields saved on a profile, withdrawn
 * controls not offered. Covers TEST-TAX-03. Decision IDs: ADR-0069, ADR-0070, ADR-0055.
 */
import { test, expect } from '@playwright/test';
import { assignCreator } from './metadataHelpers';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { blockBsiRules } from './bsiRulesHelpers';
import { useEnglishUi } from './i18nHelpers';

const GS = 'ebe77c16-3ddc-42ce-8d53-eff5b6e23334';
const mapping = readFileSync(fileURLToPath(new URL(`../../schemas/bsi/taxonomy/${GS}.taxonomy.json`, import.meta.url)), 'utf8');
const catalog = {
  catalog: {
    uuid: 'eeeeeeee-0000-4000-8000-000000000001',
    metadata: { title: 'Mapped catalog', 'last-modified': '2026-12-18T06:14:13Z', version: '1', 'oscal-version': '1.2.3', 'document-ids': [{ scheme: 'https://www.ietf.org/rfc/rfc9562', identifier: GS }] },
    groups: [
      { id: '_8c802b3e-567c-4dd2-a7d0-c915659deb57', title: 'Personal', controls: [{ id: 'P1', title: 'Active control' }, { id: 'P2', title: 'Old control', props: [{ name: 'status', value: 'withdrawn' }] }] },
      { id: '_f479aa5a-6dd9-4b9b-973e-8c4f85b074ed', title: 'Detektion', controls: [{ id: 'D1', title: 'Detect things' }] },
    ],
  },
};

test('taxonomy filter, scope fields and withdrawn controls', async ({ page }) => {
  await blockBsiRules(page);
  let live = 0;
  await page.route(/taxonomy_mappings/, (route) => {
    live++;
    return route.fulfill({ status: 200, contentType: 'text/plain', body: mapping });
  });
  await page.goto('/#/catalogs');
  await useEnglishUi(page);
  await page.getByTestId('catalog-upload-input').setInputFiles({ name: 'c.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(catalog)) });
  await page.getByRole('link', { name: 'Mapped catalog' }).click();
  await page.getByTestId('tab-grouping').click();
  await page.getByTestId('taxonomy-l1').selectOption('Detect');
  await expect(page.getByTestId('catalog-group')).toHaveCount(1);
  expect(live).toBe(1);

  await page.goto('/#/profiles/assistant');
  await page.getByTestId('md-title').fill('Scoped profile');
  await page.getByTestId('md-remarks-textarea').fill('What it is for');
  await assignCreator(page);
  await page.getByTestId('md-scope-targetAudience').fill('KMU');
  await page.getByTestId('md-scope-product').fill('Keycloak');
  await page.getByTestId('profile-assistant-source-picker-input').fill('Mapped');
  await page.getByTestId('es-result').first().click();
  await page.getByTestId('profile-assistant-mode-by-id').click();
  await expect(page.getByTestId('control-checklist-item')).toHaveCount(2);
  await expect(page.getByTestId('control-checklist-withdrawn')).toBeVisible();
  await page.getByTestId('control-checklist-checkbox').first().check();
  await page.getByTestId('profile-assistant-create').click();
  await expect(page.getByTestId('metadata-scope-targetAudience')).toHaveText('KMU');
  await expect(page.getByTestId('metadata-scope-product')).toHaveText('Keycloak');
});
