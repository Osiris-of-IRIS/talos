/**
 * E2E: BSI's rules on import, in a real browser under the real Content-Security-Policy (no `eval`,
 * ADR-0061): the live rule file is used, the findings open after the upload, can be filtered, and are
 * a tab on the detail page. Decision IDs: ADR-0061, ADR-0002, ADR-0001. Covers TEST-BSIRULES-04.
 */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { blockBsiRules, serveBsiRules } from './bsiRulesHelpers';
import { useEnglishUi } from './i18nHelpers';
import { useOscalExpert } from './settingsHelpers';

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const overlay = JSON.parse(readFileSync(path('../../schemas/bsi/bsi_oscal_overlay_schema.json'), 'utf8'));
const FILE = path('../data/bsi-rules/component-definition-findings.json');

test('findings of the live rules open after the upload and stay on the detail page', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await serveBsiRules(page, { ...overlay, $id: 'urn:bsi:sdt:oscal-overlay:9.0.0' });
  await useOscalExpert(page);
  await page.goto('/#/component-definitions');
  await useEnglishUi(page);
  await page.getByTestId('compdef-upload-input').setInputFiles(FILE);

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByTestId('finding-card')).toHaveCount(9);
  await expect(dialog.getByTestId('findings-meta')).toContainText('9.0.0');
  await dialog.getByTestId('findings-kind-namespace').click();
  await expect(dialog.getByTestId('finding-card')).toHaveCount(2);
  await dialog.getByTestId('findings-search').fill('sec_level');
  await expect(dialog.getByTestId('finding-card')).toHaveCount(1);
  await dialog.getByTestId('modal-close').click();
  await expect(dialog).toBeHidden();

  await page.getByRole('link', { name: 'BSI rules: component-definition with findings' }).click();
  await page.getByTestId('tab-bsi-rules').click();
  await expect(page.getByTestId('finding-card')).toHaveCount(9);
  expect(errors.filter((e) => /Content Security Policy|unsafe-eval/i.test(e))).toEqual([]);
});

test('without the live rules the bundled copy is used', async ({ page }) => {
  await blockBsiRules(page);
  await useOscalExpert(page);
  await page.goto('/#/component-definitions');
  await useEnglishUi(page);
  await page.getByTestId('compdef-upload-input').setInputFiles(FILE);
  await expect(page.getByTestId('findings-meta')).toContainText('bundled');
});
