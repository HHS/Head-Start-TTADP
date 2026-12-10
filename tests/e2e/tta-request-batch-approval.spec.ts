import { type APIRequestContext, expect, type Locator, type Page, test } from '@playwright/test';
import { query } from '../utils/common';

/**
 * A COR approving several TTA requests at once from the Active TTA requests table (TTAHUB-6021).
 * The requests are set up through the API: two awaiting the COR's approval, one awaiting another
 * COR's, one still with its reviewer and one the reviewer sent back to its creator. The COR then
 * selects them in the browser, and what is checked is that only their own two were approved.
 */

// Seeded users (see src/seeders/20201124160449-users.js), as in tta-request.spec.ts. Another
// region 1 user is made a backup COR too, so a request can be sent to someone else.
const CREATOR = { id: 5 };
const REVIEWER = { id: 10 };
const BACKUP_COR = { id: 1 };
const OTHER_COR = { id: 6 };
const REGION_ID = 1;
const READ_WRITE_TTA_REQUESTS = 10;
const REVIEW_TTA_REQUESTS = 11;
const BACKUP_APPROVE_TTA_REQUESTS = 13;
const FEATURE_FLAG = 'recipient_tta_request';

// the recipient's grant with no monitoring goal, as in tta-request-goals.spec.ts
const GRANT = '09HP01112';

const NOT_APPROVER_ALERT =
  'If you would like to approve multiple requests, select only those you are the approver on and use the actions menu to approve.';

type Permission = { userId: number; scopeId: number };
const PERMISSIONS: Permission[] = [
  { userId: CREATOR.id, scopeId: READ_WRITE_TTA_REQUESTS },
  { userId: REVIEWER.id, scopeId: REVIEW_TTA_REQUESTS },
  { userId: BACKUP_COR.id, scopeId: BACKUP_APPROVE_TTA_REQUESTS },
  { userId: OTHER_COR.id, scopeId: BACKUP_APPROVE_TTA_REQUESTS },
];

// what this spec added, so cleanup leaves anything that was already there
const granted: Permission[] = [];
let addedFlag = false;
let templateId: number | null = null;
const requestIds: number[] = [];

let grantId: number;
let recipientId: number;

type Row = Record<string, unknown>;
type TtaRequest = { id: number; displayId: string };

const rowsOf = async (response: Awaited<ReturnType<typeof query>>) => {
  const [rows] = await response.json();
  return rows as Row[];
};

const sql = async (request: APIRequestContext, command: string) =>
  rowsOf(await query(request, command));

const actAs = (page: Page, userId: number) =>
  page.setExtraHTTPHeaders({ 'playwright-user-id': String(userId) });

/** calls the API as this user */
const callApi = (
  request: APIRequestContext,
  userId: number,
  method: 'POST' | 'PUT',
  path: string,
  data?: unknown
) =>
  request.fetch(`/api/${path}`, {
    method,
    headers: { 'playwright-user-id': String(userId) },
    data,
  });

/** calls the API as this user, failing the test on anything but a success */
async function api(
  request: APIRequestContext,
  userId: number,
  method: 'POST' | 'PUT',
  path: string,
  data?: unknown
) {
  const response = await callApi(request, userId, method, path, data);
  expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBe(true);
  return response.json();
}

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
    context: '<p>Batch approval context</p>',
    creatorNotes: '',
    reviewerId: REVIEWER.id,
  });
  return { id: Number(draft.id), displayId: draft.displayId };
}

/** a request the reviewer has sent on to this COR for approval */
async function awaitingApprovalBy(request: APIRequestContext, corId: number) {
  const ttaRequest = await submitted(request);
  await api(request, REVIEWER.id, 'PUT', `tta-requests/${ttaRequest.id}/review`, {
    status: 'approved',
    assignedStaffIds: [REVIEWER.id],
    approverId: corId,
    note: '',
  });
  return ttaRequest;
}

/** a request the reviewer has sent back to its creator for changes */
async function sentBackToCreator(request: APIRequestContext) {
  const ttaRequest = await submitted(request);
  await api(request, REVIEWER.id, 'PUT', `tta-requests/${ttaRequest.id}/review`, {
    status: 'needs_action',
    note: 'Please add more detail',
  });
  return ttaRequest;
}

/** the request's status, its approvers and how many goals its approval linked it to */
async function requestState(request: APIRequestContext, ttaRequestId: number) {
  const [state] = await sql(
    request,
    `SELECT tr.status,
       COALESCE((SELECT json_agg(json_build_object('userId', "userId", 'status', status))
         FROM "TtaRequestApprovers" WHERE "ttaRequestId" = tr.id AND "deletedAt" IS NULL), '[]')
         AS approvers,
       (SELECT count(*)::int FROM "TtaRequestGoals" WHERE "ttaRequestId" = tr.id) AS "goalCount",
       (SELECT count(*)::int FROM "TtaRequestNotes"
         WHERE "ttaRequestId" = tr.id AND step = 'approver') AS "approverNoteCount"
     FROM "TtaRequests" tr WHERE tr.id = ${ttaRequestId};`
  );
  return state;
}

const awaitingState = (corId: number) => ({
  status: 'awaiting_approval',
  approvers: [{ userId: corId, status: null }],
  goalCount: 0,
  approverNoteCount: 0,
});

/** the TTA requests table with this title, Active or Approved */
const requestsTable = (page: Page, title: string): Locator =>
  page
    .locator('.ttahub-tta-requests-table')
    .filter({ has: page.getByRole('heading', { name: title, exact: true }) });

/** the request's row in the TTA requests table with this title */
const requestRow = (page: Page, displayId: string, table = 'Active TTA requests') =>
  requestsTable(page, table)
    .getByRole('row')
    .filter({ has: page.getByRole('link', { name: displayId, exact: true }) });

/** the request's checkbox in the active table */
const checkbox = (page: Page, ttaRequest: TtaRequest) =>
  requestsTable(page, 'Active TTA requests').getByRole('checkbox', {
    name: `Select ${ttaRequest.displayId}`,
  });

/** toggles the request's checkbox in the active table, checking it took */
async function toggle(page: Page, ttaRequest: TtaRequest) {
  const wasChecked = await checkbox(page, ttaRequest).isChecked();
  // the USWDS checkbox's input is visually hidden and its label has no text to click, so it is
  // toggled from the keyboard, as a keyboard user would
  await checkbox(page, ttaRequest).focus();
  await page.keyboard.press('Space');
  await expect(checkbox(page, ttaRequest)).toBeChecked({ checked: !wasChecked });
}

/** the active table's actions menu, opened */
async function openActions(page: Page) {
  await page.getByRole('button', { name: /open actions for active tta requests/i }).click();
  return page.getByRole('menu');
}

test.describe('TTA request batch approval', () => {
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

    // a curated template of the spec's own, so the goals approval creates are only this spec's
    const name = '(E2E TTA request batch approval) The recipient will improve enrollment.';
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
      // their grants, notes, reviewers, approvers, assigned staff and goal links cascade with them
      await sql(request, `DELETE FROM "TtaRequests" WHERE id IN (${requestIds.join(', ')});`);
    }
    if (templateId) {
      const goals = `SELECT id FROM "Goals" WHERE "goalTemplateId" = ${templateId}`;
      await sql(request, `DELETE FROM "GoalStatusChanges" WHERE "goalId" IN (${goals});`);
      await sql(request, `DELETE FROM "GoalCollaborators" WHERE "goalId" IN (${goals});`);
      await sql(request, `DELETE FROM "Objectives" WHERE "goalId" IN (${goals});`);
      await sql(request, `DELETE FROM "Goals" WHERE id IN (${goals});`);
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

  test('a COR approves only the selected requests awaiting their approval', async ({
    page,
    request,
  }) => {
    const mine = [
      await awaitingApprovalBy(request, BACKUP_COR.id),
      await awaitingApprovalBy(request, BACKUP_COR.id),
    ];
    const otherCors = await awaitingApprovalBy(request, OTHER_COR.id);
    const withReviewer = await submitted(request);
    const withCreator = await sentBackToCreator(request);
    const notMine = [otherCors, withReviewer, withCreator];

    await test.step('starting state: two await the COR, one another COR, two are not ready', async () => {
      for (const ttaRequest of mine) {
        // eslint-disable-next-line no-await-in-loop
        expect(await requestState(request, ttaRequest.id)).toEqual(awaitingState(BACKUP_COR.id));
      }
      expect(await requestState(request, otherCors.id)).toEqual(awaitingState(OTHER_COR.id));
      expect(await requestState(request, withReviewer.id)).toEqual(
        expect.objectContaining({ status: 'submitted', approvers: [] })
      );
      expect(await requestState(request, withCreator.id)).toEqual(
        expect.objectContaining({ status: 'needs_action', approvers: [] })
      );
    });

    await test.step('the API refuses a batch with a request sent to another COR, approving none', async () => {
      const response = await callApi(request, BACKUP_COR.id, 'PUT', 'tta-requests/approve', {
        ids: [mine[0].id, otherCors.id],
      });
      expect(response.status()).toBe(403);
      expect(await requestState(request, mine[0].id)).toEqual(awaitingState(BACKUP_COR.id));
      expect(await requestState(request, otherCors.id)).toEqual(awaitingState(OTHER_COR.id));
    });

    await actAs(page, BACKUP_COR.id);
    await page.goto('/tta-requests');
    // other specs' requests share this table, so every row is shown rather than one page; the
    // approved table may still be empty, with no page size to pick, until these are approved
    await requestsTable(page, 'Active TTA requests')
      .getByLabel('Select per page')
      .selectOption('all');
    for (const ttaRequest of [...mine, ...notMine]) {
      // eslint-disable-next-line no-await-in-loop
      await expect(requestRow(page, ttaRequest.displayId)).toBeVisible();
    }

    await test.step('selecting requests the COR is not the approver on warns them', async () => {
      await toggle(page, mine[0]);
      await toggle(page, mine[1]);
      await expect(page.getByText(NOT_APPROVER_ALERT)).toHaveCount(0);
      await expect(
        requestsTable(page, 'Active TTA requests').getByText('2 selected')
      ).toBeVisible();

      for (const ttaRequest of notMine) {
        // eslint-disable-next-line no-await-in-loop
        await toggle(page, ttaRequest);
        // eslint-disable-next-line no-await-in-loop
        await expect(page.getByText(NOT_APPROVER_ALERT)).toBeVisible();
        // eslint-disable-next-line no-await-in-loop
        const menu = await openActions(page);
        // eslint-disable-next-line no-await-in-loop
        await expect(menu.getByRole('button', { name: 'Export selected rows' })).toBeVisible();
        // eslint-disable-next-line no-await-in-loop
        await expect(menu.getByRole('button', { name: 'Approve selected requests' })).toHaveCount(
          0
        );
        // eslint-disable-next-line no-await-in-loop
        await page.keyboard.press('Escape');
        // eslint-disable-next-line no-await-in-loop
        await toggle(page, ttaRequest);
        // eslint-disable-next-line no-await-in-loop
        await expect(page.getByText(NOT_APPROVER_ALERT)).toHaveCount(0);
      }
    });

    await test.step('cancelling the confirmation approves nothing', async () => {
      const menu = await openActions(page);
      await expect(menu.getByRole('button')).toHaveText([
        'Approve selected requests',
        'Export selected rows',
        'Export table',
      ]);
      await menu.getByRole('button', { name: 'Approve selected requests' }).click();

      const modal = page.getByRole('dialog');
      await expect(
        modal.getByRole('heading', { name: 'Are you sure you want to continue?' })
      ).toBeVisible();
      await expect(modal.getByText('All selected TTA requests will be approved.')).toBeVisible();
      // batch approval takes no notes
      await expect(modal.getByRole('textbox')).toHaveCount(0);
      await modal.getByRole('button', { name: 'Cancel' }).click();
      await expect(modal).toBeHidden();

      for (const ttaRequest of mine) {
        // eslint-disable-next-line no-await-in-loop
        expect(await requestState(request, ttaRequest.id)).toEqual(awaitingState(BACKUP_COR.id));
      }
    });

    await test.step("continuing approves the COR's selected requests", async () => {
      const menu = await openActions(page);
      await menu.getByRole('button', { name: 'Approve selected requests' }).click();
      const approved = page.waitForResponse(
        (response) =>
          response.url().endsWith('/api/tta-requests/approve') &&
          response.request().method() === 'PUT'
      );
      await page.getByRole('dialog').getByRole('button', { name: 'Continue' }).click();
      expect((await approved).ok()).toBe(true);
      await requestsTable(page, 'Approved TTA requests')
        .getByLabel('Select per page')
        .selectOption('all');

      // they move from the active table to the approved one, and the selection is cleared
      for (const ttaRequest of mine) {
        // eslint-disable-next-line no-await-in-loop
        await expect(requestRow(page, ttaRequest.displayId)).toHaveCount(0);
        // eslint-disable-next-line no-await-in-loop
        await expect(requestRow(page, ttaRequest.displayId, 'Approved TTA requests')).toBeVisible();
      }
      await expect(
        requestsTable(page, 'Active TTA requests').getByRole('checkbox', { checked: true })
      ).toHaveCount(0);
    });

    await test.step('only the requests awaiting the COR were approved', async () => {
      for (const ttaRequest of mine) {
        // eslint-disable-next-line no-await-in-loop
        expect(await requestState(request, ttaRequest.id)).toEqual({
          status: 'approved',
          approvers: [{ userId: BACKUP_COR.id, status: 'approved' }],
          goalCount: 1,
          approverNoteCount: 1,
        });
      }

      expect(await requestState(request, otherCors.id)).toEqual(awaitingState(OTHER_COR.id));
      expect(await requestState(request, withReviewer.id)).toEqual(
        expect.objectContaining({ status: 'submitted', approvers: [], goalCount: 0 })
      );
      expect(await requestState(request, withCreator.id)).toEqual(
        expect.objectContaining({ status: 'needs_action', approvers: [], goalCount: 0 })
      );
      for (const ttaRequest of notMine) {
        // eslint-disable-next-line no-await-in-loop
        await expect(requestRow(page, ttaRequest.displayId)).toBeVisible();
      }
    });
  });
});
