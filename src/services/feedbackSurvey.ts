import stringify from 'csv-stringify/lib/sync';
import moment from 'moment-timezone';
import { col, fn, Op, type WhereOptions } from 'sequelize';
import { FEEDBACK_SURVEY_STATUSES } from '../constants';
import { logger } from '../logger';
import db from '../models';
import { openOnDay, surveyRequestError, todayDateOnly } from './feedbackSurveyDefinitions';

const {
  FeedbackSurvey,
  FeedbackSurveyCompletion,
  FeedbackSurveyDefinition,
  FeedbackSurveyQuestion,
} = db;

export type ResponseValue = 'yes' | 'no';

export type SurveyAnswerInput = {
  questionId: number;
  response: ResponseValue;
  comment?: string;
};

export type SaveFeedbackSurveyInput = {
  surveyId: number;
  responses: SurveyAnswerInput[];
  userId: number;
  regionId?: number | null;
  timestamp?: string;
};

// A claimed submission's answers, waiting to be saved; holds nothing that identifies the user
export type FeedbackSurveyAnswersToSave = {
  surveyId: number;
  pageId: string;
  regionId: number | null;
  submittedAt: string;
  responses: SurveyAnswerInput[];
};

type SortBy = 'submittedAt' | 'pageId' | 'regionId' | 'response';
type SortDir = 'asc' | 'desc';

export type FeedbackSurveyFilters = {
  pageId?: string;
  surveyId?: number;
  response?: ResponseValue;
  q?: string;
  regionId?: number;
  submittedFrom?: string;
  submittedTo?: string;
};

// Sort values are validated by feedbackSurveyResponsesQuerySchema before they get here
export type GetFeedbackSurveysInput = FeedbackSurveyFilters & {
  sortBy?: SortBy;
  sortDir?: SortDir;
  limit?: number;
  offset?: number;
};

export type FeedbackSurveySummary = {
  totals: Record<ResponseValue, number>;
  byMonth: { month: string; yes: number; no: number }[];
  filterOptions: {
    regionIds: number[];
  };
};

export type GetFeedbackSurveysResult = {
  rows: Array<Record<string, unknown>>;
  count: number;
};

/**
 * Loads the survey a submission is for and confirms it is currently showing,
 * and that the answers cover exactly the survey's questions.
 * Holds a shared lock on the survey until the claim's transaction ends, so an admin closing or
 * reopening it (FOR UPDATE), or the nightly expiry, waits for the completion to commit. The
 * answers follow in their own transaction, so they can land just after a close; they were
 * accepted while the survey was open.
 */
async function getSurveyForSubmission(surveyId: number, responses: SurveyAnswerInput[]) {
  const today = todayDateOnly();
  // No include: Postgres can't apply FOR SHARE to the nullable side of an outer join
  const survey = await FeedbackSurveyDefinition.findOne({
    where: {
      id: surveyId,
      status: FEEDBACK_SURVEY_STATUSES.ACTIVE,
      ...openOnDay(today),
    },
    lock: db.Sequelize.Transaction.LOCK.SHARE,
  });

  if (!survey) {
    // 410 so the client can tell a closed survey apart from an invalid submission
    throw surveyRequestError('Survey is not currently active', 410);
  }

  const questions = await FeedbackSurveyQuestion.findAll({
    where: { surveyId: survey.id },
    attributes: ['id'],
  });

  const questionIds = questions.map((q) => q.id).sort();
  const answeredIds = responses.map((r) => r.questionId).sort();

  if (
    questionIds.length !== answeredIds.length ||
    questionIds.some((id, i) => id !== answeredIds[i])
  ) {
    throw surveyRequestError('Every survey question must be answered exactly once');
  }

  return survey;
}

/**
 * First step of a submission, run in the request's transaction: confirms the survey is open and
 * the answers fit it, and claims the user's one completion. Rejects a second submission with a
 * 409. Returns the answers for saveFeedbackSurveyAnswers to save once this transaction commits.
 */
export async function claimFeedbackSurveyCompletion(
  feedbackData: SaveFeedbackSurveyInput
): Promise<FeedbackSurveyAnswersToSave> {
  const { surveyId, responses, timestamp, userId, regionId } = feedbackData;

  const survey = await getSurveyForSubmission(surveyId, responses);
  const completedAt = timestamp ? new Date(timestamp) : new Date();
  // Answers keep only the (Eastern) date so they can't be matched to the completion's exact time
  const submittedAt = timestamp
    ? moment(timestamp).tz('America/New_York').format('YYYY-MM-DD')
    : todayDateOnly();

  // Claim the user's one completion before the answers are saved, so a retry or a second tab
  // can't record the survey twice. The unique (userId, surveyId) index makes this safe under
  // concurrency.
  const [, claimed] = await FeedbackSurveyCompletion.findOrCreate({
    where: { surveyId: survey.id, userId },
    defaults: { surveyId: survey.id, pageId: survey.pageId, userId, completedAt },
  });
  if (!claimed) {
    throw surveyRequestError('You have already answered this survey', 409);
  }

  let normalizedRegionId = regionId ?? null;
  if (normalizedRegionId === null) {
    const user = await db.User.findByPk(userId, { attributes: ['homeRegionId'] });
    normalizedRegionId = user?.homeRegionId ?? null;
  }

  return {
    surveyId: survey.id,
    pageId: survey.pageId,
    regionId: normalizedRegionId,
    submittedAt,
    responses,
  };
}

/**
 * Second step of a submission, run once the completion's transaction has committed: saves the
 * anonymous answers in a transaction of their own, so no database data (such as a shared
 * Postgres xmin) ties them to the user's completion. Must not be called inside another
 * transaction. If the answers can't be saved, the user's completion is removed so they can
 * answer again, and the error is rethrown.
 */
export async function saveFeedbackSurveyAnswers(
  answers: FeedbackSurveyAnswersToSave,
  userId: number
) {
  const { surveyId, pageId, regionId, submittedAt, responses } = answers;

  let feedback;
  try {
    // An explicit transaction, so these queries never join a transaction still set in CLS
    feedback = await db.sequelize.transaction((transaction) =>
      FeedbackSurvey.bulkCreate(
        responses.map(({ questionId, response, comment }) => ({
          pageId,
          surveyId,
          questionId,
          response,
          regionId,
          comment: comment || '',
          submittedAt,
        })),
        // With LOG_QUERIES on, this insert would be logged next to the completion's insert
        { transaction, logging: false }
      )
    );
  } catch (error) {
    try {
      await db.sequelize.transaction((transaction) =>
        FeedbackSurveyCompletion.destroy({ where: { surveyId, userId }, transaction })
      );
    } catch {
      logger.error('Unable to release feedback survey completion after a failed save', {
        surveyId,
      });
    }
    throw error;
  }

  // No answer ids or region here: logged next to the request, they would identify the user
  logger.info('Survey feedback submitted', { surveyId, answerCount: feedback.length });

  return feedback;
}

type FeedbackSurveyWhere = WhereOptions & Record<string | symbol, unknown>;

// Escape LIKE wildcards so user input is matched literally
const escapeLike = (value: string) => value.replace(/[\\%_]/g, (match) => `\\${match}`);

function buildFeedbackSurveyWhere(filters: FeedbackSurveyFilters): FeedbackSurveyWhere {
  const { pageId, surveyId, response, q, regionId, submittedFrom, submittedTo } = filters;
  const where: FeedbackSurveyWhere = {};

  if (pageId) {
    where.pageId = pageId;
  }

  if (surveyId !== undefined) {
    where.surveyId = surveyId;
  }

  if (response) {
    where.response = response;
  }

  if (regionId !== undefined) {
    where.regionId = regionId;
  }

  if (q) {
    const pattern = `%${escapeLike(q)}%`;
    where[Op.or] = [{ pageId: { [Op.iLike]: pattern } }, { comment: { [Op.iLike]: pattern } }];
  }

  if (submittedFrom || submittedTo) {
    const submittedAt: Record<symbol, string> = {};

    if (submittedFrom) {
      submittedAt[Op.gte] = submittedFrom;
    }

    if (submittedTo) {
      submittedAt[Op.lte] = submittedTo;
    }

    where.submittedAt = submittedAt;
  }

  return where;
}

export async function getFeedbackSurveys(
  filters: GetFeedbackSurveysInput = {}
): Promise<GetFeedbackSurveysResult> {
  const { sortBy = 'submittedAt', sortDir = 'desc', limit = 100, offset = 0 } = filters;

  const { rows, count } = await FeedbackSurvey.findAndCountAll({
    where: buildFeedbackSurveyWhere(filters),
    include: [
      { model: FeedbackSurveyQuestion, as: 'question', attributes: ['id', 'questionText'] },
    ],
    // Secondary sort on id keeps paging stable when the primary column has ties
    order: [
      [sortBy, sortDir.toUpperCase()],
      ['id', 'DESC'],
    ],
    limit,
    offset,
  });

  return { rows, count };
}

/**
 * Aggregates for the admin responses page: yes/no totals and monthly counts for the
 * current filters, plus the region values that can be filtered on.
 */
export async function getFeedbackSurveySummary(
  filters: FeedbackSurveyFilters = {}
): Promise<FeedbackSurveySummary> {
  const where = buildFeedbackSurveyWhere(filters);
  const month = fn('to_char', col('submittedAt'), 'YYYY-MM');

  const [byMonthRows, regionRows] = await Promise.all([
    FeedbackSurvey.findAll({
      attributes: [[month, 'month'], 'response', [fn('COUNT', col('id')), 'count']],
      where,
      group: [month, 'response'],
      order: [[month, 'ASC']],
      raw: true,
    }) as Promise<{ month: string; response: ResponseValue; count: string }[]>,
    FeedbackSurvey.findAll({
      attributes: [[fn('DISTINCT', col('regionId')), 'regionId']],
      where: { regionId: { [Op.ne]: null } },
      order: [[col('regionId'), 'ASC']],
      raw: true,
    }) as Promise<{ regionId: number }[]>,
  ]);

  const totals = { yes: 0, no: 0 };
  const months = new Map<string, { month: string; yes: number; no: number }>();

  byMonthRows.forEach(({ month: key, response, count }) => {
    const value = Number(count);
    totals[response] += value;
    const entry = months.get(key) ?? { month: key, yes: 0, no: 0 };
    entry[response] += value;
    months.set(key, entry);
  });

  return {
    totals,
    byMonth: [...months.values()],
    filterOptions: {
      regionIds: regionRows.map(({ regionId }) => regionId),
    },
  };
}

// Same guard as the goal dashboard export: prefix text a spreadsheet would read as a formula
// (e.g. a comment of "=1+1") so it opens as plain text
const CSV_FORMULA_PREFIX_PATTERN = /^\s*[=+\-@]/;

const sanitizeCsvRecord = (record: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(record).map(([key, value]) => [
      key,
      CSV_FORMULA_PREFIX_PATTERN.test(value) ? `'${value}` : value,
    ])
  );

/**
 * Every response matching the filters as CSV, in the same order as the table.
 */
export async function getFeedbackSurveysCsv(
  filters: GetFeedbackSurveysInput = {}
): Promise<string> {
  const { sortBy = 'submittedAt', sortDir = 'desc' } = filters;

  const rows = await FeedbackSurvey.findAll({
    where: buildFeedbackSurveyWhere(filters),
    include: [{ model: FeedbackSurveyQuestion, as: 'question', attributes: ['questionText'] }],
    order: [
      [sortBy, sortDir.toUpperCase()],
      ['id', 'DESC'],
    ],
  });

  const records = rows.map((row) =>
    sanitizeCsvRecord({
      Submitted: row.submittedAt,
      Region: row.regionId ? `Region ${row.regionId}` : '',
      'Page ID': row.pageId,
      Question: row.question?.questionText || '',
      Response: row.response === 'yes' ? 'Yes' : 'No',
      Comment: row.comment || '',
    })
  );

  return stringify(records, {
    header: true,
    quoted: true,
    quoted_empty: true,
    columns: ['Submitted', 'Region', 'Page ID', 'Question', 'Response', 'Comment'],
  });
}
