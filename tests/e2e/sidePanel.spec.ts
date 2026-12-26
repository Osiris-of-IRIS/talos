/**
 * E2E: the panel beside the page, with the shipped example (ADR-0113), and the libraries of other publishers (ADR-0112). BSI's catalog comes from
 * a golden copy. Decision IDs: ADR-0001, ADR-0112, ADR-0113. Covers TEST-PANEL-E2E-01, TEST-LIB-E2E-15.
 */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { useEnglishUi } from './i18nHelpers';

const bsi = readFileSync(fileURLToPath(new URL('../data/bsi/grundschutz-plusplus-community-institute-excerpt.json', import.meta.url)), 'utf-8');
const NIST = {
  'NIST_SP-800-53_rev5_catalog.json': { catalog: { uuid: '11111111-0000-4000-8000-000000000001', metadata: { title: 'SP 800-53', version: '5.2.0', 'oscal-version': 'v1.2.3', 'last-modified': '2026-10-22T10:00:00Z' }, controls: [{ id: 'ac-1', title: 'Policy and Procedures' }] } },
  'NIST_SP-800-53_rev5_LOW-baseline_profile.json': {
    profile: {
      uuid: '11111111-0000-4000-8000-000000000002',
      metadata: { title: 'SP 800-53 LOW', version: '5.2.0', 'oscal-version': '1.2.3', 'last-modified': '2026-10-22T10:00:00Z' },
      imports: [{ href: '#84cbf061-eb87-4ec1-8112-1f529232e907', 'include-controls': [{ 'with-ids': ['ac-1'] }] }],
      'back-matter': { resources: [{ uuid: '84cbf061-eb87-4ec1-8112-1f529232e907', rlinks: [{ href: '../../../../nist.gov/SP800-53/rev5/json/NIST_SP-800-53_rev5_catalog.json', 'media-type': 'application/oscal.catalog+json' }] }] },
    },
  },
};

test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!localhost)/, (route) => {
    const name = decodeURIComponent(route.request().url()).split('/').pop()!;
    const body = name === 'Grundschutz++-resolved_catalog.json' ? bsi : name in NIST ? JSON.stringify(NIST[name as keyof typeof NIST]) : null;
    return body ? route.fulfill({ status: 200, contentType: 'text/plain', body }) : route.abort();
  });
  await page.goto('/#/library');
  await useEnglishUi(page);
});

async function loadExample(page: Page) {
  await page.getByTestId('library-item').first().getByRole('button').click();
  await expect(page.getByTestId('toast').filter({ hasText: 'Grundschutz++' })).toBeVisible();
  await page.goto('/#/assets');
  await page.getByTestId('assets-load-example').click();
  await expect(page.getByTestId('toast').filter({ hasText: 'example documents added' })).toBeVisible();
}
const wider = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test('on a large screen it stands beside the page, leads through the assessment, and stays closed when closed', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1000 });
  await loadExample(page);
  await page.goto('/#/ssps');
  await page.locator('main').getByRole('link', { name: 'Domänen-Controller', exact: true }).click();
  const panel = page.getByTestId('side-panel');
  await expect(panel.getByTestId('side-panel-steps')).toContainText('See overdue actions (1)');
  // The page keeps its width.
  expect(await page.getByTestId('ssp-detail').evaluate((m) => Math.round(m.getBoundingClientRect().width))).toBe(1280);
  expect(await wider(page)).toBeLessThanOrEqual(0);
  await panel.getByRole('link', { name: 'Ergebnisse — Domänen-Controller' }).click();
  await expect(page.getByTestId('ar-detail')).toBeVisible();
  await panel.getByRole('link', { name: 'Domänen-Controller', exact: true }).click();
  await expect(page.getByTestId('ssp-detail')).toBeVisible();
  await panel.getByRole('button', { name: 'Close the panel' }).click();
  await expect(panel).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('ssp-detail')).toBeVisible();
  await expect(panel).toHaveCount(0);
  await page.getByTestId('side-panel-toggle').click();
  await expect(panel).toBeVisible();
  await page.goto('/#/starchart');
  await expect(page.getByTestId('side-panel-toggle')).toHaveCount(0);
  await expect(panel).toHaveCount(0);
});

for (const width of [360, 1280])
  test(`at ${width} px it opens over the page`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/#/ssps');
    await expect(page.getByTestId('side-panel')).toHaveCount(0);
    expect(await wider(page)).toBeLessThanOrEqual(0);
    await page.getByTestId('side-panel-toggle').click();
    await expect(page.getByTestId('side-panel')).toBeInViewport();
    expect(await wider(page)).toBeLessThanOrEqual(0);
    await page.getByTestId('side-panel').getByRole('link', { name: /Plan an assessment/ }).click();
    await expect(page.getByTestId('side-panel')).toHaveCount(0);
    await expect(page).toHaveURL(/assessment-plans\/assistant/);
  });

test('a NIST baseline and its catalog come from the library and fit together', async ({ page }) => {
  await page.getByTestId('library-search').fill('800-53');
  await page.getByTestId('library-other-publishers').getByRole('button').click();
  await page.getByTestId('library-other-types').getByRole('button').click();
  const item = (name: string) => page.getByTestId('library-item').filter({ hasText: name });
  await item('NIST SP 800-53 Rev. 5 [catalog]').getByRole('button').click();
  await expect(item('NIST SP 800-53 Rev. 5 [catalog]')).toContainText(/in your workspace|newer than your copy/);
  await item('LOW baseline').getByRole('button').click();
  await expect(item('LOW baseline')).toContainText(/in your workspace|newer than your copy/);
  await page.goto('/#/profiles');
  await page.getByTestId('profile-item').getByRole('link').first().click();
  await page.getByTestId('tab-imports').click();
  await expect(page.getByTestId('profile-detail-include-control')).toContainText('Policy and Procedures');
  await expect(page.getByTestId('profile-detail-unresolved-banner')).toHaveCount(0);
});
