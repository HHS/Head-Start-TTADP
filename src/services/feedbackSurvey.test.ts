import moment from 'moment-timezone';
import { Op } from 'sequelize';
import db from '../models';
import { createUser } from '../testUtils';
import {
  claimFeedbackSurveyCompletion,
  getFeedbackSurveySummary,
  getFeedbackSurveys,
  getFeedbackSurveysCsv,
  type SaveFeedbackSurveyInput,
  saveFeedbackSurveyAnswers,
} from './feedbackSurvey';

const {
  FeedbackSurvey,
  FeedbackSurveyCompletion,
  FeedbackSurveyDefinition,
  FeedbackSurveyQuestion,
  User,
} = db;

const today = moment().tz('America/New_York');

// A full submission as the route makes it: claim the completion, then save the answers
const saveFeedbackSurvey = async (input: SaveFeedbackSurveyInput) => {
  const answers = await claimFeedbackSurveyCompletion(input);
  return { feedback: await saveFeedbackSurveyAnswers(answers, input.userId) };
};
const dateOnly = (m: moment.Moment) => m.format('YYYY-MM-DD');

describe('Survey feedback service', () => {
  const suffix = `${Date.now()}`;
  const pageId = `test-page-${suffix}`;
  const otherPageId = `test-other-page-${suffix}`;
  let user: { id: number; homeRegionId: number };
  let secondUser: { id: number; homeRegionId: number };
  let survey: { id: number; pageId: string };
  let otherSurvey: { id: number };
  let closedSurvey: { id: number };
  let questions: Array<{ id: number }>;
  let otherQuestion: { id: number };
  let closedQuestion: { id: number };

  const surveyIds = () => [survey.id, otherSurvey.id, closedSurvey.id];

  const answers = (first: 'yes' | 'no', second: 'yes' | 'no', comment = '') => [
    { questionId: questions[0].id, response: first, comment },
    { questionId: questions[1].id, response: second },
  ];

  beforeAll(async () => {
    [user, secondUser] = await Promise.all([
      createUser({ homeRegionId: 5 }),
      createUser({ homeRegionId: 7 }),
    ]);

    const window = {
      startDate: dateOnly(today.clone().subtract(1, 'day')),
      endDate: dateOnly(today.clone().add(1, 'day')),
    };

    [survey, otherSurvey, closedSurvey] = await Promise.all([
      FeedbackSurveyDefinition.create({ pageId, ...window, status: 'active' }),
      FeedbackSurveyDefinition.create({ pageId: otherPageId, ...window, status: 'active' }),
      FeedbackSurveyDefinition.create({
        pageId,
        ...window,
        status: 'closed',
        closedAt: new Date(),
      }),
    ]);

    questions = await FeedbackSurveyQuestion.bulkCreate([
      { surveyId: survey.id, questionText: 'First question?', order: 1 },
      { surveyId: survey.id, questionText: 'Second question?', order: 2 },
    ]);
    [otherQuestion, closedQuestion] = await Promise.all([
      FeedbackSurveyQuestion.create({ surveyId: otherSurvey.id, questionText: 'Other?', order: 1 }),
      FeedbackSurveyQuestion.create({
        surveyId: closedSurvey.id,
        questionText: 'Closed?',
        order: 1,
      }),
    ]);
  });

  afterEach(async () => {
    await Promise.all([
      FeedbackSurvey.destroy({ where: { surveyId: surveyIds() } }),
      FeedbackSurveyCompletion.destroy({ where: { surveyId: surveyIds() } }),
    ]);
  });

  afterAll(async () => {
    await FeedbackSurveyQuestion.destroy({ where: { surveyId: surveyIds() } });
    await FeedbackSurveyDefinition.destroy({ where: { id: surveyIds() } });
    await User.destroy({ where: { id: [user.id, secondUser.id] } });
    await db.sequelize.close();
  });

  it('persists one row per answered question', async () => {
    const { feedback } = await saveFeedbackSurvey({
      surveyId: survey.id,
      responses: answers('yes', 'no', 'Useful content'),
      timestamp: '2026-03-12T12:30:00.000Z',
      userId: user.id,
    });

    expect(feedback).toHaveLength(2);

    const stored = await FeedbackSurvey.findAll({
      where: { id: feedback.map((f) => f.id) },
      order: [['questionId', 'ASC']],
    });

    expect(stored.map((s) => s.questionId)).toEqual(questions.map((q) => q.id));
    expect(stored.map((s) => s.response)).toEqual(['yes', 'no']);
    expect(stored.map((s) => s.comment)).toEqual(['Useful content', '']);
    stored.forEach((s) => {
      expect(s.pageId).toBe(pageId);
      expect(s.surveyId).toBe(survey.id);
      expect(s.regionId).toBe(user.homeRegionId);
      expect(s.get('userRoles')).toBeUndefined();
      // Date only (Eastern), and no user link, so answers stay anonymous
      expect(s.submittedAt).toBe('2026-03-12');
      expect(s.id).toMatch(/^[0-9a-f-]{36}$/);
      expect(s.get('userId')).toBeUndefined();
      expect(s.get('createdAt')).toBeUndefined();
    });

    const completion = await FeedbackSurveyCompletion.findOne({
      where: { surveyId: survey.id, userId: user.id },
    });
    expect(completion.completedAt.toISOString()).toBe('2026-03-12T12:30:00.000Z');
  });

  it('stores late-evening Eastern submissions on the Eastern date', async () => {
    const { feedback } = await saveFeedbackSurvey({
      surveyId: survey.id,
      responses: answers('yes', 'no'),
      // 11:30pm Eastern on March 12
      timestamp: '2026-03-13T03:30:00.000Z',
      userId: user.id,
    });

    expect(feedback[0].submittedAt).toBe('2026-03-12');
  });

  it('defaults submittedAt to now when missing', async () => {
    const before = Date.now();

    const { feedback } = await saveFeedbackSurvey({
      surveyId: survey.id,
      responses: answers('yes', 'yes'),
      userId: user.id,
    });

    expect(feedback[0].submittedAt).toBe(
      moment(before).tz('America/New_York').format('YYYY-MM-DD')
    );
  });

  it('rejects submissions for closed surveys with a 410', async () => {
    await expect(
      saveFeedbackSurvey({
        surveyId: closedSurvey.id,
        responses: [{ questionId: closedQuestion.id, response: 'yes' }],
        userId: user.id,
      })
    ).rejects.toMatchObject({ message: 'Survey is not currently active', statusCode: 410 });
  });

  it('holds a shared lock on the survey so it cannot close mid-submission', async () => {
    const findOne = jest.spyOn(db.FeedbackSurveyDefinition, 'findOne');

    try {
      await expect(
        saveFeedbackSurvey({
          surveyId: closedSurvey.id,
          responses: [{ questionId: closedQuestion.id, response: 'yes' }],
          userId: user.id,
        })
      ).rejects.toThrow();

      expect(findOne).toHaveBeenCalledWith(
        expect.objectContaining({ lock: db.Sequelize.Transaction.LOCK.SHARE })
      );
    } finally {
      findOne.mockRestore();
    }
  });

  it('rejects submissions that skip a question or answer another survey', async () => {
    await expect(
      saveFeedbackSurvey({
        surveyId: survey.id,
        responses: [{ questionId: questions[0].id, response: 'yes' }],
        userId: user.id,
      })
    ).rejects.toThrow('Every survey question must be answered exactly once');

    await expect(
      saveFeedbackSurvey({
        surveyId: survey.id,
        responses: [
          { questionId: questions[0].id, response: 'yes' },
          { questionId: otherQuestion.id, response: 'yes' },
        ],
        userId: user.id,
      })
    ).rejects.toThrow('Every survey question must be answered exactly once');
  });

  it('retrieves and filters feedback by survey, response, and text', async () => {
    await saveFeedbackSurvey({
      surveyId: survey.id,
      responses: answers('yes', 'no', 'Great page'),
      userId: user.id,
    });
    await saveFeedbackSurvey({
      surveyId: otherSurvey.id,
      responses: [{ questionId: otherQuestion.id, response: 'yes', comment: 'Great too' }],
      userId: secondUser.id,
    });

    const filtered = await getFeedbackSurveys({
      surveyId: survey.id,
      response: 'yes',
      q: 'Great',
    });

    expect(filtered.count).toBe(1);
    expect(filtered.rows[0].pageId).toBe(pageId);
    expect((filtered.rows[0].question as { questionText: string }).questionText).toBe(
      'First question?'
    );
  });

  it('sorts feedback by response', async () => {
    await saveFeedbackSurvey({
      surveyId: survey.id,
      responses: answers('no', 'yes'),
      userId: user.id,
    });

    const sorted = await getFeedbackSurveys({
      surveyId: survey.id,
      sortBy: 'response',
      sortDir: 'asc',
    });

    expect(sorted.rows.map((r) => r.response)).toEqual(['yes', 'no']);
  });

  it('filters feedback by submitted date range, inclusive', async () => {
    const { feedback } = await saveFeedbackSurvey({
      surveyId: survey.id,
      responses: answers('yes', 'no'),
      userId: user.id,
    });

    await FeedbackSurvey.update({ submittedAt: '2026-03-01' }, { where: { id: feedback[0].id } });
    await FeedbackSurvey.update({ submittedAt: '2026-03-25' }, { where: { id: feedback[1].id } });

    const filtered = await getFeedbackSurveys({
      surveyId: survey.id,
      submittedFrom: '2026-03-15',
      submittedTo: '2026-03-25',
    });

    expect(filtered.count).toBe(1);
    expect(filtered.rows[0].id).toBe(feedback[1].id);
  });

  it('filters feedback by regionId', async () => {
    await saveFeedbackSurvey({
      surveyId: survey.id,
      responses: answers('yes', 'yes'),
      userId: user.id,
      regionId: 4,
    });
    await saveFeedbackSurvey({
      surveyId: survey.id,
      responses: answers('no', 'no'),
      userId: secondUser.id,
      regionId: 5,
    });

    const filtered = await getFeedbackSurveys({ surveyId: survey.id, regionId: 4 });

    expect(filtered.count).toBe(2);
    for (const row of filtered.rows) {
      expect(row.regionId).toBe(4);
    }
  });

  it('matches search text literally, including LIKE wildcards', async () => {
    await saveFeedbackSurvey({
      surveyId: survey.id,
      responses: answers('yes', 'no', '100% useful'),
      userId: user.id,
    });

    const literal = await getFeedbackSurveys({ surveyId: survey.id, q: '100%' });
    expect(literal.count).toBe(1);

    const wildcard = await getFeedbackSurveys({ surveyId: survey.id, q: '%' });
    expect(wildcard.count).toBe(1);

    const underscore = await getFeedbackSurveys({ surveyId: survey.id, q: '_' });
    expect(underscore.count).toBe(0);
  });

  it('summarizes yes/no totals by month and lists filter options', async () => {
    const { feedback } = await saveFeedbackSurvey({
      surveyId: survey.id,
      responses: answers('yes', 'no'),
      userId: user.id,
      regionId: 6,
    });
    await saveFeedbackSurvey({
      surveyId: survey.id,
      responses: answers('yes', 'yes'),
      userId: secondUser.id,
      regionId: 6,
    });
    await FeedbackSurvey.update(
      { submittedAt: '2026-01-15' },
      { where: { id: feedback.map((f) => f.id) } }
    );

    const summary = await getFeedbackSurveySummary({ surveyId: survey.id });

    expect(summary.totals).toEqual({ yes: 3, no: 1 });
    const january = summary.byMonth.find((m) => m.month === '2026-01');
    expect(january).toEqual({ month: '2026-01', yes: 1, no: 1 });
    expect(summary.byMonth.reduce((sum, m) => sum + m.yes + m.no, 0)).toBe(4);
    expect(summary.filterOptions.regionIds).toContain(6);
    expect(summary.filterOptions).not.toHaveProperty('userRoles');

    const noOnly = await getFeedbackSurveySummary({ surveyId: survey.id, response: 'no' });
    expect(noOnly.totals).toEqual({ yes: 0, no: 1 });
  });

  it('exports matching feedback as CSV', async () => {
    await saveFeedbackSurvey({
      surveyId: survey.id,
      responses: answers('yes', 'no', 'Has "quotes", and commas'),
      userId: user.id,
      regionId: 3,
    });

    const csv = await getFeedbackSurveysCsv({
      surveyId: survey.id,
      sortBy: 'response',
      sortDir: 'asc',
    });
    const lines = csv.trim().split('\n');

    expect(lines[0]).toBe(
      '"Submitted","Region","Page ID","Question","Response","Comment"'
    );
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain(`"Region 3","${pageId}"`);
    expect(lines[1]).toContain('"First question?","Yes","Has ""quotes"", and commas"');
    expect(lines[2]).toContain('"Second question?","No",""');
  });

  it('neutralizes spreadsheet formulas in exported text', async () => {
    await saveFeedbackSurvey({
      surveyId: survey.id,
      responses: [
        { questionId: questions[0].id, response: 'yes', comment: '=HYPERLINK("http://x")' },
        { questionId: questions[1].id, response: 'no', comment: '  +1+1' },
      ],
      userId: user.id,
    });

    const csv = await getFeedbackSurveysCsv({
      surveyId: survey.id,
      sortBy: 'response',
      sortDir: 'asc',
    });

    expect(csv).toContain(`"'=HYPERLINK(""http://x"")"`);
    expect(csv).toContain(`"'  +1+1"`);
  });

  it('records the completion and rejects a second submission without saving answers', async () => {
    await saveFeedbackSurvey({
      surveyId: survey.id,
      responses: answers('yes', 'no'),
      timestamp: '2026-03-31T16:30:00.000Z',
      userId: user.id,
    });

    await expect(
      saveFeedbackSurvey({ surveyId: survey.id, responses: answers('no', 'no'), userId: user.id })
    ).rejects.toMatchObject({ statusCode: 409, message: 'You have already answered this survey' });

    const completions = await FeedbackSurveyCompletion.findAll({
      where: { surveyId: survey.id, userId: user.id },
    });
    expect(completions).toHaveLength(1);
    expect(completions[0].completedAt.toISOString()).toBe('2026-03-31T16:30:00.000Z');
    expect(completions[0].pageId).toBe(pageId);
    expect(await FeedbackSurvey.count({ where: { surveyId: survey.id } })).toBe(2);
  });

  it('keeps the answer insert out of query logs', async () => {
    const bulkCreate = jest.spyOn(FeedbackSurvey, 'bulkCreate');
    try {
      await saveFeedbackSurvey({
        surveyId: survey.id,
        responses: answers('yes', 'yes'),
        userId: user.id,
      });
      expect(bulkCreate).toHaveBeenCalledWith(
        expect.any(Array),
        expect.objectContaining({ logging: false })
      );
    } finally {
      bulkCreate.mockRestore();
    }
  });

  it('saves the answers in a different transaction from the completion', async () => {
    const { feedback } = await saveFeedbackSurvey({
      surveyId: survey.id,
      responses: answers('yes', 'no'),
      userId: user.id,
    });

    // xmin is the id of the transaction that inserted a row; a shared one would link them
    const [completionRows, answerRows] = await Promise.all([
      FeedbackSurveyCompletion.findAll({
        attributes: [[db.sequelize.literal('xmin::text'), 'xmin']],
        where: { surveyId: survey.id, userId: user.id },
        raw: true,
      }),
      FeedbackSurvey.findAll({
        attributes: [[db.sequelize.literal('xmin::text'), 'xmin']],
        where: { id: feedback.map((f) => f.id) },
        raw: true,
      }),
    ]);

    expect(completionRows).toHaveLength(1);
    expect(answerRows).toHaveLength(2);
    for (const answer of answerRows) {
      expect(answer.xmin).not.toBe(completionRows[0].xmin);
    }
  });

  it('releases the completion when the answers fail to save', async () => {
    const bulkCreate = jest
      .spyOn(FeedbackSurvey, 'bulkCreate')
      .mockRejectedValueOnce(new Error('insert failed') as never);
    try {
      await expect(
        saveFeedbackSurvey({
          surveyId: survey.id,
          responses: answers('yes', 'yes'),
          userId: user.id,
        })
      ).rejects.toThrow('insert failed');
    } finally {
      bulkCreate.mockRestore();
    }

    expect(
      await FeedbackSurveyCompletion.count({ where: { surveyId: survey.id, userId: user.id } })
    ).toBe(0);

    // So the user can answer again
    const { feedback } = await saveFeedbackSurvey({
      surveyId: survey.id,
      responses: answers('no', 'no'),
      userId: user.id,
    });
    expect(feedback).toHaveLength(2);
  });

  it('saves only one of two concurrent submissions from the same user', async () => {
    const results = await Promise.allSettled([
      saveFeedbackSurvey({
        surveyId: survey.id,
        responses: answers('yes', 'yes'),
        userId: user.id,
      }),
      saveFeedbackSurvey({ surveyId: survey.id, responses: answers('no', 'no'), userId: user.id }),
    ]);

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
    expect(await FeedbackSurvey.count({ where: { surveyId: survey.id } })).toBe(2);
    expect(
      await FeedbackSurveyCompletion.count({ where: { surveyId: survey.id, userId: user.id } })
    ).toBe(1);
  });

  it('tracks completion separately per survey', async () => {
    await saveFeedbackSurvey({
      surveyId: survey.id,
      responses: answers('yes', 'yes'),
      userId: user.id,
    });
    await saveFeedbackSurvey({
      surveyId: otherSurvey.id,
      responses: [{ questionId: otherQuestion.id, response: 'yes' }],
      userId: user.id,
    });

    const count = await FeedbackSurveyCompletion.count({
      where: { userId: user.id, surveyId: { [Op.in]: [survey.id, otherSurvey.id] } },
    });

    expect(count).toBe(2);
  });
});
