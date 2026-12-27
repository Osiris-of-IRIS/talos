/**
 * E2E: the example environment as a whole (ADR-0063) — one click loads assets, SSPs and assessments
 * without network; the dashboard shows the findings; the BSI catalog and the Passwortrichtlinie are
 * open references until imported from the BSI library with one click each. BSI's files are served from
 * golden copies. Follows the E2E convention in docs/testing.md.
 * Decision IDs: ADR-0001, ADR-0063, ADR-0060, ADR-0054. Covers TEST-EXDOC-03.
 */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { useEnglishUi } from './i18nHelpers';

const bsi = (name: string) => readFileSync(fileURLToPath(new URL(`../data/bsi/${name}`, import.meta.url)), 'utf-8');
const STAFF = 'Mitarbeitende (alle Standorte)';

test('example environment: dashboard, open references, import from the BSI library', async ({ page }) => {
  let online = false;
  await page.route(/^https?:\/\/(?!localhost)/, (route) => {
    const url = decodeURIComponent(route.request().url());
    const body = !online
      ? undefined
      : url.endsWith('Grundschutz++-resolved_catalog.json')
        ? bsi('grundschutz-plusplus-community-institute-excerpt.json')
        : url.endsWith('Passwortrichtlinie-component_definition.json')
          ? bsi('passwortrichtlinie-component_definition.json')
          : url.endsWith('basethreats.csv')
            ? 'ID,Begriff\nG 0.14,Ausspähen von Informationen\nG 0.30,Unberechtigte Nutzung\n'
            : undefined;
    return body ? route.fulfill({ status: 200, contentType: 'text/plain', body }) : route.abort();
  });

  await page.goto('/#/assets');
  await useEnglishUi(page);
  await page.getByTestId('assets-load-example').click();
  await expect(page.getByTestId('toast').filter({ hasText: '22 example documents added' })).toBeVisible();

  // Offline: the findings are on the dashboard already.
  await page.goto('/#/dashboard?tab=assessments');
  await page.getByTestId('dashboard-assessment-by-ssp').getByRole('button').click();
  const row = page.getByTestId('dashboard-assessment').getByRole('row').filter({ hasText: STAFF });
  await expect(row).toContainText(/7\s*5\s*2\s*3/);

  // The catalog: one click on the assets page, then the controls have names.
  online = true;
  await page.goto('/#/assets');
  await page.getByTestId('missing-library-catalog-import').click();
  await expect(page.getByTestId('missing-library-catalogs')).toHaveCount(0);

  await page.goto('/#/dashboard?tab=implementation&view=threats');
  await page.getByTestId('dashboard-risk-by-ssp').getByRole('button').click();
  await expect(page.getByTestId('dashboard-risk-table').getByRole('row').filter({ hasText: STAFF })).toContainText(/0\s*0\s*2/);

  // From a threat to its controls: the catalog opens with the filter set (ADR-0035 §4a).
  await page.getByTestId('dashboard-risk-by-threat').getByRole('button').click();
  const threat = page.getByTestId('dashboard-threat-row').first();
  const controls = await threat.getByTestId('dashboard-threat-controls').innerText();
  await threat.getByRole('link').first().click();
  await expect(page.getByTestId('catalog-control')).toHaveCount(Number(controls));
  await expect(page.getByTestId('attribute-filter-reset')).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId('dashboard-threat-table')).toBeVisible();

  // From the same threat to an SSP that leaves it open: only its controls against the threat (ADR-0035 §4b, ADR-0097 §10a).
  await threat.getByTestId('threat-ssps-toggle').first().click();
  await threat.getByTestId('threat-ssps').getByRole('link').first().click();
  await expect(page.getByTestId('ssp-status-filter')).toBeVisible();
  await expect(page.getByTestId('attribute-filter-reset')).toBeVisible();
  expect(page.url()).toContain('threats=G+0.');

  await page.goto('/#/ssps');
  await page.getByRole('link', { name: STAFF }).click();
  await page.getByTestId('tab-control-implementation').click();
  await expect(page.getByTestId('ssp-section-control-impl')).toContainText('Passwortmanager');

  // The Passwortrichtlinie: open, imported, resolved — also after a reload.
  await page.getByTestId('tab-implementation').click();
  await expect(page.getByTestId('ssp-cd-reference-open')).toContainText('Passwortrichtlinie');
  await page.getByTestId('ssp-cd-reference-import').click();
  await expect(page.getByTestId('ssp-cd-reference-resolved')).toBeVisible();
  await expect(page.getByTestId('ssp-component-stale-badge')).toHaveCount(0);
  await page.reload();
  await page.getByTestId('tab-implementation').click();
  await page.getByTestId('ssp-cd-reference-resolved').getByRole('link').click();
  await expect(page.getByTestId('compdef-detail')).toBeVisible();
});
