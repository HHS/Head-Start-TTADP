import express from 'express';
import moment from 'moment-timezone';
import request from 'supertest';
import SCOPES from '../../middleware/scopeConstants';
import db from '../../models';
import { currentUserId } from '../../services/currentUser';
import { userById } from '../../services/users';
import { createUser } from '../../testUtils';
import feedbackRouter from '.';

// Runs the real router, transaction wrapper, and services, so the answers are saved after the
// request's transaction commits, as in production; only the session user, the access check's
// user lookup, and the RequestErrors write are mocked
jest.mock('../../services/requestErrors', () => jest.fn().mockResolvedValue(1));
jest.mock('../../services/currentUser');
jest.mock('../../services/users');

const {
  FeedbackSurvey,
  FeedbackSurveyCompletion,
  FeedbackSurveyDefinition,
  FeedbackSurveyQuestion,
  User,
} = db;

const app = express();
app.use(express.json());
app.use('/api/feedback', feedbackRouter);

// xmin is the id of the transaction that inserted a row
const xmins = async (model, where) =>
  (
    (await model.findAll({
      attributes: [[db.sequelize.literal('xmin::text'), 'xmin']],
      where,
      raw: true,
    })) as { xmin: string }[]
  ).map(({ xmin }) => xmin);

describe('feedback survey submission anonymity', () => {
  const today = moment().tz('America/New_York');
  let user: { id: number };
  let survey: { id: number };
  let question: { id: number };

  const submit = () =>
    request(app)
      .post('/api/feedback/survey')
      .send({ surveyId: survey.id, responses: [{ questionId: question.id, response: 'yes' }] });

  beforeAll(async () => {
    user = await createUser({ homeRegionId: 5 });
    survey = await FeedbackSurveyDefinition.create({
      pageId: `test-anonymity-${Date.now()}`,
      startDate: today.clone().subtract(1, 'day').format('YYYY-MM-DD'),
      endDate: today.clone().add(1, 'day').format('YYYY-MM-DD'),
      status: 'active',
    });
    question = await FeedbackSurveyQuestion.create({
      surveyId: survey.id,
      questionText: 'Was this page helpful?',
      order: 1,
    });
  });

  beforeEach(() => {
    (currentUserId as jest.Mock).mockResolvedValue(user.id);
    (userById as jest.Mock).mockResolvedValue({
      id: user.id,
      flags: [],
      permissions: [{ regionId: 14, scopeId: SCOPES.ADMIN }],
    });
  });

  afterEach(async () => {
    await Promise.all([
      FeedbackSurvey.destroy({ where: { surveyId: survey.id } }),
      FeedbackSurveyCompletion.destroy({ where: { surveyId: survey.id } }),
    ]);
  });

  afterAll(async () => {
    await FeedbackSurveyQuestion.destroy({ where: { surveyId: survey.id } });
    await FeedbackSurveyDefinition.destroy({ where: { id: survey.id } });
    await User.destroy({ where: { id: user.id } });
    await db.sequelize.close();
  });

  it('saves the answers in a different transaction from the completion', async () => {
    const res = await submit();

    expect(res.status).toBe(201);
    const [completionXmins, answerXmins] = await Promise.all([
      xmins(FeedbackSurveyCompletion, { surveyId: survey.id, userId: user.id }),
      xmins(FeedbackSurvey, { surveyId: survey.id }),
    ]);
    expect(completionXmins).toHaveLength(1);
    expect(answerXmins).toHaveLength(1);
    expect(answerXmins[0]).not.toBe(completionXmins[0]);
  });

  it('releases the completion and responds 500 when the answers fail to save', async () => {
    const bulkCreate = jest
      .spyOn(FeedbackSurvey, 'bulkCreate')
      .mockRejectedValueOnce(new Error('insert failed') as never);

    try {
      const res = await submit();
      expect(res.status).toBe(500);
    } finally {
      bulkCreate.mockRestore();
    }

    expect(
      await FeedbackSurveyCompletion.count({ where: { surveyId: survey.id, userId: user.id } })
    ).toBe(0);
    expect((await submit()).status).toBe(201);
  });
});
