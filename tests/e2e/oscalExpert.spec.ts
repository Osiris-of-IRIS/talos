/**
 * E2E: the OSCAL expert option (ADR-0066) — off by default no compliance badge on a compliant document;
 * switched on in the settings, the badge appears and the choice survives a reload. Covers TEST-EXPERT-02.
 */
import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { useEnglishUi } from './i18nHelpers';

const FILE = fileURLToPath(new URL('../data/component-definition-with-creator.json', import.meta.url));

test('compliance badges appear only for OSCAL experts', async ({ page }) => {
  await page.goto('/#/component-definitions');
  await useEnglishUi(page);
  await page.getByTestId('compdef-upload-input').setInputFiles(FILE);
  await expect(page.getByTestId('compdef-item')).toHaveCount(1);
  await expect(page.getByTestId('compliance-badge')).toHaveCount(0);

  await page.goto('/#/settings?tab=views');
  await page.getByTestId('settings-oscal-expert').check();
  await page.goto('/#/component-definitions');
  await expect(page.getByTestId('compliance-badge')).toHaveAttribute('data-status', 'compliant');
  await page.reload();
  await expect(page.getByTestId('compliance-badge')).toHaveAttribute('data-status', 'compliant');
});
