/**
 * E2E: a component-definition with a capability and its reference catalog, and a profile that adds a property to a control and
 * removes one kind of item (ADR-0088, ADR-0089). Decision IDs: ADR-0001, ADR-0088, ADR-0089. Covers TEST-CDEF-CAP-E2E-01.
 */
import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { blockBsiRules } from './bsiRulesHelpers';

const data = (f: string) => fileURLToPath(new URL(`../data/${f}`, import.meta.url));

test('describe a capability of two components', async ({ page }) => {
  await page.goto('/#/component-definitions/new');
  await page.getByTestId('md-title').fill('Backup');
  await page.getByTestId('tab-components').click();
  for (const title of ['restic', 'Storage']) {
    await page.getByTestId('add-component').click();
    await page.getByTestId('component-title').last().fill(title);
  }
  await page.getByTestId('tab-capabilities').click();
  await page.getByTestId('capability-add').click();
  await page.getByTestId('capability-name').fill('Off-site backup');
  await page.getByTestId('capability-description-textarea').fill('Copies to a second site.');
  for (const title of ['restic', 'Storage']) {
    await page.getByTestId('capability-component-pick').selectOption({ label: title });
    await page.getByTestId('capability-component-add').click();
    await page.getByTestId('capability-component-description').last().fill(`What ${title} does`);
  }
  await page.getByTestId('save-compdef').click();
  await page.getByTestId('tab-capabilities').click();
  await expect(page.getByTestId('cdef-capability')).toContainText('Off-site backup');
  await expect(page.getByTestId('cdef-capability')).toContainText('What Storage does');
});

test('tailor a control with every kind of alter', async ({ page }) => {
  await blockBsiRules(page);
  await page.goto('/#/catalogs');
  await page.getByTestId('catalog-upload-input').setInputFiles(data('catalog-minimal.json'));
  await expect(page.getByTestId('catalog-item')).toHaveCount(1);
  await page.goto('/#/profiles');
  await page.getByTestId('profile-upload-input').setInputFiles(data('profile-tailored.json'));
  await page.getByTestId('profile-item').getByText('Tailored Kernel Profile').click();
  await page.getByTestId('profile-edit').click();
  await page.getByTestId('md-scope-securityLevel').fill('high');
  await page.getByTestId('tab-modify').click();
  await page.getByTestId('modify-control-toggle').click();
  await page.getByTestId('alter-add-kind').selectOption('title');
  await page.getByTestId('alter-add-title').fill('Renamed by the profile');
  await page.getByTestId('alter-add-submit').click();
  await page.getByTestId('alter-remove-kind').selectOption('by-item-name');
  await page.getByTestId('alter-remove-item-name').selectOption('link');
  await page.getByTestId('alter-remove-add').click();
  await page.getByTestId('save-profile').click();
  await expect(page.getByTestId('metadata-scope-securityLevel')).toHaveText('high');
  await expect(page.getByTestId('metadata-props')).toContainText('chapters-structure');
  await page.getByTestId('tab-modify').click();
  await expect(page.getByTestId('modify-control-toggle')).toContainText('Renamed by the profile');
});
