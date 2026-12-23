/**
 * E2E: the OSCAL expert option (ADR-0066) — off by default no compliance badge on a compliant document;
 * switched on in the settings, the badge appears and the choice survives a reload. Then every tab of every
 * kind of document and every assistant explains its part of OSCAL (ADR-0084). Covers TEST-EXPERT-02.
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

const data = (file: string) => fileURLToPath(new URL(`../data/${file}`, import.meta.url));
const DOCUMENTS = [
  ['catalogs', 'catalog', 'catalog-minimal.json', false],
  ['profiles', 'profile', 'profile-tailored.json', true],
  ['mappings', 'mapping', 'mapping-collection-minimal.json', false],
  ['component-definitions', 'compdef', 'component-definition-minimal.json', true],
  ['ssps', 'ssp', 'ssp-on-tailored-profile.json', true],
  ['assessment-plans', 'ap', 'assessment-plan-minimal.json', true],
  ['assessment-results', 'ar', 'assessment-results-minimal.json', true],
  ['poams', 'poam', 'poam-minimal.json', true],
] as const;

test('with the option on, every document, tab and assistant is explained, also on a phone', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/#/settings?tab=views');
  await page.getByTestId('settings-oscal-expert').check();
  await page.setViewportSize({ width: 360, height: 780 });
  for (const assistant of ['/profiles/assistant', '/component-definitions/assistant', '/bootstrap', '/assessment-plans/assistant']) {
    await page.goto(`/#${assistant}`);
    await expect(page.locator('[data-testid^="oscal-note-assistant_"]'), assistant).toBeVisible();
  }
  for (const [path, item, file, editable] of DOCUMENTS) {
    await page.goto(`/#/${path}`);
    await page.getByTestId(`${item}-upload-input`).setInputFiles(data(file));
    const link = page.getByTestId(`${item}-item`).first().getByRole('link').first();
    await expect(link).toBeVisible();
    const address = (await link.getAttribute('href'))!;
    for (const suffix of editable ? ['', '/edit'] : ['']) {
      await page.goto(`/${address}${suffix}`);
      await expect(page.locator('[data-testid^="oscal-note-document_"]')).toHaveCount(1);
      for (const tab of await page.getByRole('tab').all()) {
        await tab.click();
        const id = (await tab.getAttribute('data-testid'))!.slice(4);
        if (id !== 'bsi-rules') await expect(page.getByTestId(`tabpanel-${id}`).locator('[data-testid^="oscal-note-tab_"]'), `${path}${suffix} ${id}`).toBeVisible();
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), path).toBeLessThanOrEqual(0);
    }
  }
});
