/**
 * E2E: the whole compliance workflow in one workspace, as a user does it — adopt Grundschutz++ from the
 * BSI library, load the example assets, bootstrap SSPs, describe a control in a new SSP, plan its audit,
 * record results, create the POA&M, and see each step on the dashboard. Every other spec starts from
 * uploaded fixtures; this one hands each step's own output to the next. BSI's files are served from golden
 * copies. Decision IDs: ADR-0001, ADR-0039, ADR-0053, ADR-0057, ADR-0058, ADR-0059, ADR-0060, ADR-0063.
 * Covers TEST-WORKFLOW-E2E-01.
 */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { useEnglishUi } from './i18nHelpers';

const bsi = (name: string) => readFileSync(fileURLToPath(new URL(`../data/bsi/${name}`, import.meta.url)), 'utf-8');
/** An example asset the shipped example documents have no SSP for: the bootstrap creates it. */
const SYSTEM = 'Active Directory';
const EXAMPLE_SSPS = 6;
const RUN = 'Audit 2027-Q1';
const DESCRIPTION = 'Set up by the standard server build.';

const UPSTREAM: Record<string, string> = {
  'Grundschutz++-resolved_catalog.json': bsi('grundschutz-plusplus-community-institute-excerpt.json'),
  'target_object_categories.csv': bsi('target_object_categories.csv'),
};

/** The numbers of the SSP's rows in the dashboard's two tables. */
async function dashboardRows(page: Page): Promise<{ coverage: string[]; assessment: string[] }> {
  await page.goto('/#/dashboard?tab=implementation');
  await page.getByTestId('dashboard-control-by-ssp-toggle').click();
  const cells = async (table: string) => {
    const row = page.getByTestId(table).locator('tbody tr').filter({ has: page.getByText(SYSTEM, { exact: true }) });
    await expect(row).toHaveCount(1);
    return (await row.locator('td').allInnerTexts()).map((x) => x.trim()).slice(1);
  };
  const coverage = await cells('dashboard-control-table');
  await page.getByTestId('tab-assessments').click();
  await page.getByTestId('dashboard-assessment-by-ssp-toggle').click();
  return { coverage, assessment: await cells('dashboard-assessment-table') };
}

test('from the BSI library to the dashboard: catalog, assets, SSP, plan, results, POA&M', async ({ page }) => {
  test.slow(); // one flow over some 90 SSPs
  await page.route(/^https?:\/\/(?!localhost)/, (route) => {
    const file = decodeURIComponent(route.request().url()).split('/').pop()!;
    const body = UPSTREAM[file];
    return body ? route.fulfill({ status: 200, contentType: 'text/plain', body }) : route.abort();
  });

  // 1. Grundschutz++ from the BSI library.
  await page.goto('/#/library');
  await useEnglishUi(page);
  await page.getByTestId('library-item').first().getByRole('button').click();
  await expect(page.getByTestId('toast').filter({ hasText: 'Grundschutz++' })).toBeVisible();
  await page.goto('/#/catalogs');
  await expect(page.getByTestId('catalog-item')).toHaveCount(1);
  await expect(page.getByTestId('catalog-item')).toContainText('Grundschutz++');

  // 2. The example assets (and the example's own six SSPs).
  await page.goto('/#/assets');
  await page.getByTestId('assets-load-example').click();
  await expect(page.getByTestId('toast').filter({ hasText: 'example documents added' })).toBeVisible();
  await page.goto('/#/ssps');
  await expect(page.getByTestId('ssp-item')).toHaveCount(EXAMPLE_SSPS);
  await expect(page.getByRole('link', { name: SYSTEM, exact: true })).toHaveCount(0);

  // 3. SSPs for the assets, BSI-style; the example's are updated, not duplicated.
  await page.goto('/#/bootstrap');
  await page.getByTestId('bootstrap-methodology-bsi').check();
  await page.getByTestId('bootstrap-catalog-select').selectOption({ index: 1 });
  await page.getByTestId('bootstrap-next').click();
  await page.getByTestId('bootstrap-generate').click();
  await page.getByTestId('bootstrap-rerun-update').click();
  const result = page.getByTestId('bootstrap-result');
  await expect(result).toContainText(`${EXAMPLE_SSPS} SSP(s) updated`, { timeout: 30_000 });
  const created = Number((await result.innerText()).match(/(\d+) SSP\(s\) created/)![1]);
  expect(created).toBeGreaterThan(0);
  await page.goto('/#/ssps');
  await expect(page.getByTestId('ssp-item')).toHaveCount(EXAMPLE_SSPS + created);

  const before = await dashboardRows(page);

  // 4. Description and status of one control in a new SSP.
  await page.goto('/#/ssps');
  await page.getByRole('link', { name: SYSTEM, exact: true }).click();
  await expect(page.getByTestId('ssp-detail')).toBeVisible();
  await page.goto(`${page.url().split('?')[0]}/edit`);
  await page.getByTestId('tab-control-implementation').click();
  const first = page.getByTestId('ir-row').first();
  await first.getByTestId('ir-summary').click();
  await first.getByTestId('ci-add-by-component').click();
  await first.getByTestId('bc-component-select').selectOption({ label: 'This System' });
  await first.getByTestId('bc-description-textarea').fill(DESCRIPTION);
  await first.getByTestId('bc-status').selectOption('implemented');
  await page.getByTestId('save-ssp').click();
  await expect(page.getByTestId('ssp-detail')).toBeVisible();
  await page.getByTestId('tab-control-implementation').click();
  await expect(page.getByTestId('ssp-section-control-impl')).toContainText(DESCRIPTION);

  // 5. An audit plan for this SSP.
  await page.goto('/#/assessment-plans/assistant');
  await page.getByTestId('ap-run-title').fill(RUN);
  await page.getByTestId('ap-scope-ssp-select').selectOption({ label: SYSTEM });
  await expect(page.getByTestId('ap-preview-item')).toHaveAttribute('data-usable', 'true');
  await page.getByTestId('ap-generate').click();
  await page.getByTestId('ap-result').getByRole('link').click();
  await expect(page.getByTestId('ap-detail')).toBeVisible();

  // 6. Results: one control satisfied, one not.
  await page.getByTestId('ap-record-results').click();
  const rows = page.getByTestId('ar-row');
  await expect(rows.first()).toBeVisible();
  const total = await rows.count();
  expect(total).toBeGreaterThan(2);
  await rows.nth(0).getByTestId('ar-outcome').selectOption('satisfied');
  await rows.nth(1).getByTestId('ar-outcome').selectOption('not-satisfied');
  await rows.nth(1).getByTestId('ar-evidence').fill('No record of the last review.');
  await page.getByTestId('save-ar').click();
  await expect(page.getByTestId('ar-summary').first()).toContainText(
    `1 satisfied · ✗ 1 not satisfied · ○ ${total - 2} not assessed`,
  );

  // 7. The POA&M holds exactly the control that failed.
  await page.getByTestId('ar-create-poam').click();
  await expect(page.getByTestId('poam-editor')).toBeVisible();
  await expect(page.getByTestId('poam-row')).toHaveCount(1);
  await expect(page.getByTestId('poam-row')).toContainText('No record of the last review.');
  await page.getByTestId('save-poam').click();
  await expect(page.getByTestId('poam-detail')).toBeVisible();

  // 8. The dashboard shows each step.
  const after = await dashboardRows(page);
  // One column per status, then the total: exactly the described control moved from "unspecified" to "implemented".
  const headers = await page.getByTestId('dashboard-control-table').locator('thead th').allInnerTexts();
  const moved = Object.fromEntries(after.coverage.map((x, i) => [headers[i + 1]!, Number(x) - Number(before.coverage[i])]));
  expect(Object.entries(moved).filter(([name, n]) => n !== 0 && name !== 'Additional')).toEqual([
    ['Unspecified', -1],
    ['Implemented', 1],
  ]);
  // satisfied · not satisfied · outdated · never · share · last assessed · POA&M
  expect(before.assessment.slice(0, 4)).toEqual(['0', '0', '0', String(total)]);
  expect(after.assessment.slice(0, 4)).toEqual(['1', '1', '0', String(total - 2)]);
  expect(after.assessment.at(-1)).toContain('1 open');
});

test.afterEach(async ({ page }) => {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('talos');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
});
