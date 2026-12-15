import { expect, type Page, test } from '@playwright/test';
import { actAs, sql } from '../utils/common';

// Seeded users (see src/seeders/20201124160449-users.js): Hermione is an admin, so she can manage
// surveys and passes every feature flag check. User 6 is a regular user with region 2 and 3
// activity report access and no flags. Not user 5: training-report.spec.ts makes them an admin.
const ADMIN = { id: 1 };
const USER = { id: 6 };
const ADMIN_SCOPE_ID = 2;
const FEATURE_FLAG = 'feedback_survey';
const PAGE_ID = 'activity-reports-landing';
const PAGE_LABEL = 'Activity reports';
// User 6 can only see regions 2 and 3
const USER_PAGE_URL = '/activity-reports?region.in[]=2';
const QUESTION = `Did the e2e survey work? ${Date.now()}`;
const COMMENT = 'Works end to end';

const surveyButton = (page: Page) => page.getByRole('button', { name: 'Was this page helpful?' });

const touchpointsLink = (page: Page) => page.getByRole('link', { name: 'Please leave feedback' });

const activeSurveyFor = (page: Page, userId: number) =>
  page.request.get(`/api/feedback/survey/active?pageId=${PAGE_ID}`, {
    headers: { 'playwright-user-id': String(userId) },
  });

test.describe
  .serial('feedback survey', () => {
    let surveyId: number | null = null;
    let addedFlag = false;

    test.beforeAll(async ({ request }) => {
      const flagged = await sql(
        request,
        `SELECT 1 FROM "Users" WHERE id = ${USER.id} AND '${FEATURE_FLAG}' = ANY(flags);`
      );
      expect(flagged, `user ${USER.id} should start without the ${FEATURE_FLAG} flag`).toHaveLength(
        0
      );

      const admin = await sql(
        request,
        `SELECT 1 FROM "Permissions" WHERE "userId" = ${USER.id} AND "scopeId" = ${ADMIN_SCOPE_ID};`
      );
      expect(admin, `user ${USER.id} should not be an admin`).toHaveLength(0);

      // Only one survey can run on a page at a time
      const running = await sql(
        request,
        `SELECT id FROM "FeedbackSurveyDefinitions" WHERE "pageId" = '${PAGE_ID}' AND status = 'active';`
      );
      expect(running, `${PAGE_ID} should not already have an active survey`).toHaveLength(0);
    });

    test.afterAll(async ({ request }) => {
      if (surveyId) {
        // Questions, responses, and completions cascade with the survey
        await sql(request, `DELETE FROM "FeedbackSurveyDefinitions" WHERE id = ${surveyId};`);
      }
      if (addedFlag) {
        await sql(
          request,
          `UPDATE "Users" SET flags = array_remove(flags, '${FEATURE_FLAG}') WHERE id = ${USER.id};`
        );
      }
    });

    test('an admin creates a survey for a page', async ({ page, request }) => {
      await actAs(page, ADMIN.id);
      await page.goto('/admin/feedback-surveys/manage');
      await page.getByRole('link', { name: 'Create new survey' }).click();

      await page.getByLabel('Page').selectOption(PAGE_ID);
      await page.getByText('Manually close survey').click();
      await page.getByLabel('Question').fill(QUESTION);
      await page.getByRole('button', { name: 'Create survey' }).click();

      const row = page.getByRole('row').filter({ hasText: QUESTION });
      await expect(row).toBeVisible();
      await expect(row).toContainText(PAGE_LABEL);
      await expect(row).toContainText('Until closed');
      await expect(row).toContainText('Active');

      const [created] = await sql(
        request,
        `SELECT d.id FROM "FeedbackSurveyDefinitions" d
       JOIN "FeedbackSurveyQuestions" q ON q."surveyId" = d.id
       WHERE q."questionText" = '${QUESTION}';`
      );
      surveyId = Number(created.id);
    });

    test('admins see the survey without the feature flag so they can test it', async ({
      page,
      request,
    }) => {
      const flagged = await sql(
        request,
        `SELECT 1 FROM "Users" WHERE id = ${ADMIN.id} AND '${FEATURE_FLAG}' = ANY(flags);`
      );
      expect(flagged, `admin ${ADMIN.id} should not need the ${FEATURE_FLAG} flag`).toHaveLength(0);

      await actAs(page, ADMIN.id);
      await page.goto('/activity-reports');
      await expect(surveyButton(page)).toBeVisible();

      const response = await page.request.get(`/api/feedback/survey/active?pageId=${PAGE_ID}`, {
        headers: { 'playwright-user-id': String(ADMIN.id) },
      });
      expect(response.status()).toBe(200);
      expect((await response.json()).survey.id).toBe(surveyId);
    });

    test('the survey is hidden from users without the feature flag', async ({ page }) => {
      await actAs(page, USER.id);
      await page.goto(USER_PAGE_URL);
      await expect(page.getByRole('heading', { name: /Activity reports - / })).toBeVisible();
      await expect(surveyButton(page)).toHaveCount(0);

      const response = await activeSurveyFor(page, USER.id);
      expect(response.status()).toBe(403);
    });

    test('the survey is hidden from flagged non-admins during the pilot', async ({
      page,
      request,
    }) => {
      await sql(
        request,
        `UPDATE "Users" SET flags = array_append(flags, '${FEATURE_FLAG}') WHERE id = ${USER.id};`
      );
      addedFlag = true;

      await actAs(page, USER.id);
      await page.goto(USER_PAGE_URL);
      await expect(page.getByRole('heading', { name: /Activity reports - / })).toBeVisible();
      await expect(surveyButton(page)).toHaveCount(0);

      const response = await activeSurveyFor(page, USER.id);
      expect(response.status()).toBe(403);
    });

    test('an admin answers the survey once', async ({ page, request }) => {
      await actAs(page, ADMIN.id);
      await page.goto('/activity-reports');
      await expect(surveyButton(page)).toBeVisible();
      // The survey replaces the site-wide Touchpoints feedback link while it's showing
      await expect(touchpointsLink(page)).toBeHidden();
      await surveyButton(page).click();

      const modal = page.getByRole('dialog', { name: 'How did we do?' });
      const submit = modal.getByRole('button', { name: 'Submit' });
      await expect(submit).toBeDisabled();

      const question = modal.getByRole('group', { name: QUESTION });
      await question.getByText('Yes', { exact: true }).click();
      await question.getByLabel('Optional Comments').fill(COMMENT);
      await expect(
        question.getByText(`${140 - COMMENT.length} characters remaining`)
      ).toBeVisible();
      await submit.click();

      await expect(page.getByRole('button', { name: 'Submitted' })).toBeVisible();
      await expect(surveyButton(page)).toHaveCount(0);
      // Once the survey is gone, the Touchpoints link comes back
      await expect(touchpointsLink(page)).toBeVisible();

      // Completion is stored server-side, so the survey stays hidden after a reload
      await page.reload();
      await expect(page.getByRole('heading', { name: /Activity reports - / })).toBeVisible();
      await expect(surveyButton(page)).toHaveCount(0);

      const answers = await sql(
        request,
        `SELECT response, comment FROM "FeedbackSurveys" WHERE "surveyId" = ${surveyId};`
      );
      expect(answers).toEqual([{ response: 'yes', comment: COMMENT }]);
    });

    test('an admin sees the response', async ({ page }) => {
      await actAs(page, ADMIN.id);
      await page.goto('/admin/feedback-surveys/manage');

      const row = page.getByRole('row').filter({ hasText: QUESTION });
      await expect(row.getByRole('link', { name: '1' })).toBeVisible();
      await row.getByRole('link', { name: '1' }).click();

      await expect(page.getByLabel('Survey', { exact: true })).toHaveValue(String(surveyId));
      const response = page.getByRole('row').filter({ hasText: COMMENT });
      await expect(response).toContainText(QUESTION);
      await expect(response).toContainText('Yes');
      await expect(response).toContainText(PAGE_ID);
    });

    test('closing the survey removes it from the page', async ({ page }) => {
      await actAs(page, ADMIN.id);
      await page.goto('/admin/feedback-surveys/manage');

      await page
        .getByRole('row')
        .filter({ hasText: QUESTION })
        .getByRole('button', { name: /^Close survey for/ })
        .click();
      await page
        .getByRole('dialog', { name: 'Are you sure you want to close this survey?' })
        .getByRole('button', { name: 'Close survey' })
        .click();

      await expect(
        page
          .getByRole('row')
          .filter({ hasText: QUESTION })
          .getByRole('button', { name: /^Reopen survey for/ })
      ).toBeVisible();

      const response = await activeSurveyFor(page, ADMIN.id);
      expect(response.status()).toBe(200);
      expect((await response.json()).survey).toBeNull();
    });
  });
