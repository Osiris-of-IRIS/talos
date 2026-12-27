/**
 * E2E: from an unmet SOLLTE over its risk analysis to the approval of the management (ADR-0103); the POA&M counts it as accepted. No page
 * scrolls sideways on a phone. Decision IDs: ADR-0001, ADR-0103.
 * Covers TEST-RISK-E2E-01.
 */
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { useEnglishUi } from './i18nHelpers';

const data = (name: string) => fileURLToPath(new URL(`../data/${name}`, import.meta.url));
const width = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** The tailored control as a SOLLTE of BSI. */
function shouldCatalog(): { name: string; mimeType: string; buffer: Buffer } {
  const json = JSON.parse(readFileSync(data('catalog-minimal.json'), 'utf-8'));
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (typeof node !== 'object' || node === null) return;
    const o = node as Record<string, unknown>;
    if (o.name === 'statement') o.props = [...((o.props as object[] | undefined) ?? []), { name: 'modal_verb', value: 'SOLLTE' }];
    Object.values(o).forEach(visit);
  };
  visit(json);
  return { name: 'catalog.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(json)) };
}

test('from an unmet SOLLTE over the risk analysis to the approval of the management', async ({ page }) => {
  await page.route('https://raw.githubusercontent.com/**', (route) => route.abort());
  await page.goto('/#/catalogs');
  await useEnglishUi(page);
  await page.getByTestId('catalog-upload-input').setInputFiles(shouldCatalog());
  await expect(page.getByTestId('catalog-item')).toHaveCount(1);
  for (const [path, name, file] of [['profiles', 'profile', 'profile-tailored.json'], ['ssps', 'ssp', 'ssp-on-tailored-profile.json']] as const) {
    await page.goto(`/#/${path}`);
    await page.getByTestId(`${name}-upload-input`).setInputFiles(data(file));
    await expect(page.getByTestId(`${name}-item`)).toHaveCount(1);
  }
  await page.getByTestId('ssp-item').getByRole('link').first().click();
  await page.getByTestId('ssp-update-actions').click();
  const gap = page.getByTestId('action-gap');
  if ((await gap.count()) === 0) {
    await page.getByTestId('actions-unanswered').locator('summary').click();
    await page.getByTestId('actions-unanswered').getByRole('checkbox').last().check();
  }
  await page.getByTestId('actions-apply').click();
  await expect(page.getByTestId('risk-notice')).toContainText('1');
  await page.getByTestId('risk-notice').getByRole('link').click();

  await page.getByTestId('risks-unclassified').getByRole('checkbox').last().check();
  await page.getByTestId('risks-permanent').click();
  await page.getByTestId('risk-reason').fill('The machine cannot do it.');
  await page.getByTestId('decision-confirm').click();
  await page.getByTestId('risk-analyse').click();
  await page.getByTestId('risk-description').fill('Somebody takes the machine over.');
  await page.getByTestId('risk-likelihood').selectOption('frequent');
  await page.getByTestId('risk-impact').selectOption('considerable');
  await expect(page.getByTestId('risk-level')).toContainText('high');
  await page.getByTestId('risk-treatment').selectOption('mitigate');
  await page.getByTestId('risk-measures').fill('A network of its own.');
  await page.getByTestId('risk-goal-integrity').check();
  await page.getByTestId('risk-impact-reason').fill('It runs the plant.');
  await page.getByTestId('risk-residual-likelihood').selectOption('rare');
  await page.getByTestId('risk-residual-impact').selectOption('limited');
  await page.getByTestId('risk-authorized').check();
  await page.getByTestId('risk-owner').fill('Nora Feldkamp');
  await page.setViewportSize({ width: 360, height: 800 });
  expect(await width(page)).toBeLessThanOrEqual(0);
  await page.getByTestId('decision-confirm').click();

  await expect(page.getByTestId('risk-case')).toHaveAttribute('data-step', 'decide');
  expect(await width(page)).toBeLessThanOrEqual(0);
  await page.getByTestId('risk-approve').click();
  await page.getByTestId('approve-by').fill('Jonas Berg');
  await page.getByTestId('decision-confirm').click();
  await expect(page.getByTestId('risk-approval')).toContainText('Jonas Berg');
  await page.reload();
  await expect(page.getByTestId('risk-case')).toHaveAttribute('data-step', 'approved');
  await page.goto('/#/poams');
  await expect(page.getByTestId('poam-summary')).toContainText('1 accepted');
});

test.afterEach(async ({ page }) => {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('talos');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
});
