/**
 * E2E: risk management for the example company (ADR-0114): the method is saved and approved, a process with a high need gets a risk, its owner
 * rates it, the management approves it, and it is there after a reload. The pages fit a phone. Decision IDs: ADR-0001, ADR-0114.
 * Covers TEST-REG-E2E-01.
 */
import { expect, test, type Page } from '@playwright/test';
import { useEnglishUi } from './i18nHelpers';

const THREATS = 'ID,Begriff,Definition,uuid\nG 0.1,Feuer,x,u1\nG 0.14,Spionage,x,u2\nG 0.22,Manipulation von Informationen,x,u3\n';

async function example(page: Page): Promise<void> {
  await page.route('https://raw.githubusercontent.com/**', (route) => (route.request().url().endsWith('basethreats.csv') ? route.fulfill({ status: 200, body: THREATS }) : route.fulfill({ status: 404, body: '' })));
  await page.goto('/#/assets');
  await page.getByTestId('assets-load-example').click();
  await expect(page.getByTestId('assets-count')).toBeVisible({ timeout: 20_000 });
}
const width = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('from the method over a process with a high need to an approved risk', async ({ page }) => {
  await example(page);
  await useEnglishUi(page);
  await page.locator('nav a[href="#/risks"]').first().click();
  // The risk of a control in the example is in the same list.
  await expect(page.getByTestId('register-row')).toHaveCount(1);

  await page.getByTestId('register-no-method').getByRole('link').click();
  await expect(page.getByTestId('method-proposal')).toBeVisible();
  await page.getByTestId('method-acceptable').selectOption('low');
  await page.getByTestId('method-save').click();
  await page.getByTestId('approve-risk-method').click();
  await page.getByTestId('decision-confirm').click();
  await expect(page.getByTestId('approval-risk-method')).toHaveAttribute('data-state', 'valid');

  await page.getByTestId('tab-missing').click();
  const planning = page.getByTestId('missing-process').filter({ hasText: 'GP-02' });
  await planning.getByTestId('draft-start').click();
  await expect(page.getByTestId('draft-threat')).toHaveCount(2); // integrity and availability, no confidentiality
  await page.getByRole('checkbox', { name: /Feuer/ }).check();
  await page.getByTestId('decision-confirm').click();
  await expect(planning).toHaveAttribute('data-risks', '1');

  await page.getByTestId('tab-register').click();
  await page.getByRole('link', { name: /R-001/ }).click();
  await expect(page.getByTestId('risk-owner')).toHaveValue('Produktionsleitung');
  await page.getByTestId('risk-likelihood').selectOption('rare');
  await page.getByTestId('risk-impact').selectOption('existential');
  await expect(page.getByTestId('risk-level')).toContainText('medium');
  await page.getByTestId('risk-impact-reason').fill('There is only one plant.');
  await page.getByTestId('risk-treatment').selectOption('mitigate');
  await page.getByTestId('risk-measures').fill('A contract with a second plant.');
  await page.getByTestId('risk-due').fill('2099-06-30');
  await page.getByTestId('risk-residual-likelihood').selectOption('rare');
  await page.getByTestId('risk-residual-impact').selectOption('limited');
  await expect(page.getByTestId('risk-residual-level')).toContainText('meets your criteria');
  await page.getByTestId('risk-authorized').check();
  await page.getByTestId('decision-confirm').click();
  await expect(page.getByTestId('risk-step')).toHaveAttribute('data-step', 'decide');

  await page.getByTestId('risk-approve').click();
  await page.getByRole('dialog').getByTestId('decision-confirm').click();
  await expect(page.getByTestId('risk-step')).toHaveAttribute('data-step', 'treat');
  await page.reload();
  await expect(page.getByTestId('risk-approval')).toContainText('Jonas Berg');
});

test('the pages fit a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await example(page);
  await useEnglishUi(page);
  await page.goto('/#/risks?tab=missing');
  await page.getByTestId('missing-process').first().getByTestId('draft-start').click();
  await page.getByTestId('draft-own').fill('Only one supplier');
  await page.getByTestId('decision-confirm').click();
  await expect(page.getByTestId('missing-process').filter({ hasText: '✓' })).toHaveCount(1);
  for (const tab of ['missing', 'method', 'register']) {
    await page.goto(`/#/risks?tab=${tab}`);
    await page.waitForTimeout(300);
    expect(await width(page), tab).toBeLessThanOrEqual(0);
  }
  await page.getByRole('link', { name: /R-001/ }).click();
  await expect(page.getByTestId('risk-analysis-form')).toBeVisible();
  expect(await width(page), 'one risk').toBeLessThanOrEqual(0);
});
