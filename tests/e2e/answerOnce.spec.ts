/**
 * E2E: an SSP takes over what a component-definition describes once its component is imported (ADR-0102 §1). Decision IDs: ADR-0001, ADR-0102. Covers TEST-FILL-E2E-01.
 */
import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { useEnglishUi } from './i18nHelpers';

const data = (name: string) => fileURLToPath(new URL(`../data/${name}`, import.meta.url));

test('an imported component fills the controls it describes', async ({ page }) => {
  await page.goto('/#/catalogs');
  await useEnglishUi(page);
  for (const [path, name, file] of [
    ['catalogs', 'catalog', 'catalog-minimal.json'],
    ['profiles', 'profile', 'profile-tailored.json'],
    ['ssps', 'ssp', 'ssp-on-tailored-profile.json'],
  ] as const) {
    await page.goto(`/#/${path}`);
    await page.getByTestId(`${name}-upload-input`).setInputFiles(data(file));
    await expect(page.getByTestId(`${name}-item`)).toHaveCount(1);
  }
  await page.getByTestId('ssp-item').getByRole('link').first().click();
  await page.getByTestId('ssp-edit').click();
  await page.getByTestId('tab-control-implementation').click();
  // A component-definition that describes every control of the catalog.
  const ids = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open('talos');
      request.onsuccess = () => resolve(request.result);
    });
    const all = await new Promise<{ artifact: { controlImplementation: { implementedRequirements: { controlId: string }[] } } }[]>((resolve) => {
      const request = db.transaction('ssps').objectStore('ssps').getAll();
      request.onsuccess = () => resolve(request.result);
    });
    db.close();
    return all[0]!.artifact.controlImplementation.implementedRequirements.map((r) => r.controlId);
  });
  const uuid = (n: number) => `abababab-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const definition = {
    'component-definition': {
      uuid: uuid(1),
      metadata: { title: 'Policies', 'last-modified': '2026-12-20T10:00:00Z', version: '1.0', 'oscal-version': '1.2.3' },
      components: [{
        uuid: uuid(2), type: 'policy', title: 'Inventory policy', description: 'x',
        'control-implementations': [{ uuid: uuid(3), source: 'https://example.org/catalog', description: 'x', 'implemented-requirements': ids.map((id, i) => ({ uuid: uuid(10 + i), 'control-id': id, description: 'The inventory is checked every month.' })) }],
      }],
    },
  };
  await page.goto('/#/component-definitions');
  await page.getByTestId('compdef-upload-input').setInputFiles({ name: 'policies.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(definition)) });
  await expect(page.getByTestId('compdef-item')).toHaveCount(1);

  await page.goto('/#/ssps');
  await page.getByTestId('ssp-item').getByRole('link').first().click();
  await page.getByTestId('ssp-edit').click();
  await page.getByTestId('tab-implementation').click();
  await page.getByTestId('si-cd-select').selectOption({ label: 'Policies' });
  await page.getByTestId('si-component-select').selectOption({ label: 'Inventory policy' });
  await page.getByTestId('si-import').click();
  await page.getByTestId('fill-open').click();
  await expect(page.getByTestId('fill-proposal')).toHaveCount(ids.length);
  await page.getByTestId('fill-confirm').click();
  await expect(page.getByTestId('fill-offer')).toHaveCount(0);
  await page.getByTestId('save-ssp').click();
  await page.getByTestId('tab-control-implementation').click();
  const added = page.getByTestId('ssp-by-component').filter({ hasText: 'The inventory is checked every month.' });
  await expect(added).toHaveCount(ids.length);
  await expect(added.first()).toContainText('Unspecified');
});

test.afterEach(async ({ page }) => {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('talos');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
});
