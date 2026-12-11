import type { Locator, Page } from '@playwright/test';

/** the TTA requests table with this title, Active or Approved */
export const requestsTable = (page: Page, title: string): Locator =>
  page
    .locator('.ttahub-tta-requests-table')
    .filter({ has: page.getByRole('heading', { name: title, exact: true }) });

/** the request's row in the TTA requests table with this title */
export const requestRow = (page: Page, displayId: string, table = 'Active TTA requests') =>
  requestsTable(page, table)
    .getByRole('row')
    .filter({ has: page.getByRole('link', { name: displayId, exact: true }) });
