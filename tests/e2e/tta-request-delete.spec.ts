import { type APIRequestContext, expect, type Page, test } from '@playwright/test';
import { actAs, api, callApi, sql } from '../utils/common';
import { requestRow, requestsTable } from '../utils/ttaRequests';

/**
 * A TTA request's creator deleting it from the Active TTA requests table (TTAHUB-6171). The
 * requests are set up through the API. The creator deletes one through its row's actions menu,
 * after first cancelling, and what is checked is that it is soft deleted. No one else gets the
 * menu, and the API refuses a delete from anyone but the creator, or once the COR has approved.
 */

// Seeded users (see src/seeders/20201124160449-users.js), as in tta-request.spec.ts
const CREATOR = { id: 5 };
const REVIEWER = { id: 10 };
const REGION_ID = 1;
const READ_WRITE_TTA_REQUESTS = 10;
const REVIEW_TTA_REQUESTS = 11;
const FEATURE_FLAG = 'recipient_tta_request';

// the recipient's grant with no monitoring goal, as in tta-request-goals.spec.ts
const GRANT = '09HP01112';

type Permission = { userId: number; scopeId: number };
const PERMISSIONS: Permission[] = [
  { userId: CREATOR.id, scopeId: READ_WRITE_TTA_REQUESTS },
  { userId: REVIEWER.id, scopeId: REVIEW_TTA_REQUESTS },
];

// what this spec added, so cleanup leaves anything that was already there
const granted: Permission[] = [];
let addedFlag = false;
let templateId: number | null = null;
const requestIds: number[] = [];

let grantId: number;
let recipientId: number;

type TtaRequest = { id: number; displayId: string };

/** a request the creator has submitted to the reviewer */
async function submitted(request: APIRequestContext): Promise<TtaRequest> {
  const draft = await api(request, CREATOR.id, 'POST', 'tta-requests', { regionId: REGION_ID });
  requestIds.push(Number(draft.id));
  await api(request, CREATOR.id, 'PUT', `tta-requests/${draft.id}/submit`, {
    recipientId,
    grantIds: [grantId],
    recipientAware: true,
    originator: 'Recipient',
    goalTemplateId: templateId,
    citations: [],
    context: '<p>Delete context</p>',
    creatorNotes: '',
    reviewerId: REVIEWER.id,
  });
  return { id: Number(draft.id), displayId: draft.displayId };
}

/** when the request was deleted, or null while it hasn't been */
async function deletedAt(request: APIRequestContext, ttaRequestId: number) {
  const [row] = await sql(
    request,
    `SELECT "deletedAt" FROM "TtaRequests" WHERE id = ${ttaRequestId};`
  );
  return row.deletedAt;
}

/** the active table, listing every request, as the user sees it */
async function showActiveRequests(page: Page, userId: number) {
  await actAs(page, userId);
  await page.goto('/tta-requests');
  // other specs' requests share this table, so every row is shown rather than one page
  await requestsTable(page, 'Active TTA requests')
    .getByLabel('Select per page')
    .selectOption('all');
}

/** the request's own actions menu button, in its row */
const rowActionsButton = (page: Page, ttaRequest: TtaRequest) =>
  requestRow(page, ttaRequest.displayId).getByRole('button', {
    name: `Actions for ${ttaRequest.displayId}`,
  });

/** picks the action from the request's own actions menu */
async function chooseRowAction(page: Page, ttaRequest: TtaRequest, action: string) {
  await rowActionsButton(page, ttaRequest).click();
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('button')).toHaveText(['View', 'Delete']);
  await menu.getByRole('button', { name: action }).click();
}

test.describe('TTA request delete', () => {
  test.setTimeout(120000);

  test.beforeAll(async ({ request }) => {
    for (const { userId, scopeId } of PERMISSIONS) {
      // eslint-disable-next-line no-await-in-loop
      const existing = await sql(
        request,
        `SELECT 1 FROM "Permissions"
         WHERE "userId" = ${userId} AND "regionId" = ${REGION_ID} AND "scopeId" = ${scopeId};`
      );
      if (!existing.length) {
        // eslint-disable-next-line no-await-in-loop
        await sql(
          request,
          `INSERT INTO "Permissions" ("userId", "regionId", "scopeId", "createdAt", "updatedAt")
           VALUES (${userId}, ${REGION_ID}, ${scopeId}, NOW(), NOW());`
        );
        granted.push({ userId, scopeId });
      }
    }

    const flagged = await sql(
      request,
      `SELECT 1 FROM "Users" WHERE id = ${CREATOR.id} AND '${FEATURE_FLAG}' = ANY(flags);`
    );
    if (!flagged.length) {
      await sql(
        request,
        `UPDATE "Users" SET flags = array_append(flags, '${FEATURE_FLAG}') WHERE id = ${CREATOR.id};`
      );
      addedFlag = true;
    }

    const [grant] = await sql(
      request,
      `SELECT id, "recipientId" FROM "Grants" WHERE number = '${GRANT}';`
    );
    grantId = Number(grant.id);
    recipientId = Number(grant.recipientId);

    // a curated template of the spec's own; none of its requests are approved, so no goals
    const name = '(E2E TTA request delete) The recipient will improve enrollment.';
    const [template] = await sql(
      request,
      `INSERT INTO "GoalTemplates"
         ("templateName", "creationMethod", "hash", "templateNameModifiedAt", "createdAt", "updatedAt")
       VALUES ('${name}', 'Curated', md5('${name}'), NOW(), NOW(), NOW())
       RETURNING id;`
    );
    templateId = Number(template.id);
  });

  test.afterAll(async ({ request }) => {
    if (requestIds.length) {
      // soft deleted ones included; their grants, notes, reviewers and approvers cascade
      await sql(request, `DELETE FROM "TtaRequests" WHERE id IN (${requestIds.join(', ')});`);
    }
    if (templateId) {
      await sql(request, `DELETE FROM "GoalTemplates" WHERE id = ${templateId};`);
    }
    for (const { userId, scopeId } of granted) {
      // eslint-disable-next-line no-await-in-loop
      await sql(
        request,
        `DELETE FROM "Permissions"
         WHERE "userId" = ${userId} AND "regionId" = ${REGION_ID} AND "scopeId" = ${scopeId};`
      );
    }
    if (addedFlag) {
      await sql(
        request,
        `UPDATE "Users" SET flags = array_remove(flags, '${FEATURE_FLAG}') WHERE id = ${CREATOR.id};`
      );
    }
  });

  test('the creator deletes their request from the active table', async ({ page, request }) => {
    const ttaRequest = await submitted(request);

    await showActiveRequests(page, CREATOR.id);
    await expect(requestRow(page, ttaRequest.displayId)).toBeVisible();

    await test.step('cancelling the confirmation deletes nothing', async () => {
      await chooseRowAction(page, ttaRequest, 'Delete');

      const modal = page.getByRole('dialog');
      await expect(
        modal.getByRole('heading', { name: 'Are you sure you want to delete the request?' })
      ).toBeVisible();
      await expect(modal.getByText('This action cannot be undone.')).toBeVisible();
      await expect(modal.getByRole('button', { name: 'Confirm delete' })).toHaveText('Delete');
      await modal.getByRole('button', { name: 'Cancel' }).click();
      await expect(modal).toBeHidden();

      await expect(requestRow(page, ttaRequest.displayId)).toBeVisible();
      expect(await deletedAt(request, ttaRequest.id)).toBeNull();
    });

    await test.step('confirming soft deletes the request and drops it from the table', async () => {
      await chooseRowAction(page, ttaRequest, 'Delete');
      const deleted = page.waitForResponse(
        (response) =>
          response.url().endsWith(`/api/tta-requests/${ttaRequest.id}`) &&
          response.request().method() === 'DELETE'
      );
      await page.getByRole('dialog').getByRole('button', { name: 'Confirm delete' }).click();
      expect((await deleted).status()).toBe(204);

      await expect(requestRow(page, ttaRequest.displayId)).toHaveCount(0);
      expect(await deletedAt(request, ttaRequest.id)).not.toBeNull();

      // nor can it be opened any more
      const response = await request.get(`/api/tta-requests/${ttaRequest.id}`, {
        headers: { 'playwright-user-id': String(CREATOR.id) },
      });
      expect(response.status()).toBe(404);
    });
  });

  test('only the creator can delete a request, and only before it is approved', async ({
    page,
    request,
  }) => {
    const ttaRequest = await submitted(request);

    await test.step('anyone else gets no actions menu on the request', async () => {
      await showActiveRequests(page, REVIEWER.id);
      await expect(requestRow(page, ttaRequest.displayId)).toBeVisible();
      await expect(rowActionsButton(page, ttaRequest)).toHaveCount(0);
    });

    await test.step('the API refuses anyone but the creator', async () => {
      const response = await callApi(
        request,
        REVIEWER.id,
        'DELETE',
        `tta-requests/${ttaRequest.id}`
      );
      expect(response.status()).toBe(403);
      expect(await deletedAt(request, ttaRequest.id)).toBeNull();
    });

    await test.step('the API refuses the creator once the request is approved', async () => {
      // approval itself is covered by tta-request.spec.ts; only the status matters here
      await sql(
        request,
        `UPDATE "TtaRequests" SET status = 'approved', "approvedAt" = NOW()
         WHERE id = ${ttaRequest.id};`
      );
      const response = await callApi(
        request,
        CREATOR.id,
        'DELETE',
        `tta-requests/${ttaRequest.id}`
      );
      expect(response.status()).toBe(403);
      expect(await deletedAt(request, ttaRequest.id)).toBeNull();
    });
  });
});
