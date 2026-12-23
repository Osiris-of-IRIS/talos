import type { Page } from '@playwright/test';

/** Switch the OSCAL expert option on (ADR-0066): compliance badges and BSI rule findings are shown. */
export async function useOscalExpert(page: Page): Promise<void> {
  await page.goto('/#/settings?tab=views');
  await page.getByTestId('settings-oscal-expert').check();
}
