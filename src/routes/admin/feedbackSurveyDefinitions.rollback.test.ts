import express from 'express';
import request from 'supertest';
import db from '../../models';
import { currentUserId } from '../../services/currentUser';
import feedbackSurveyDefinitionsRouter from './feedbackSurveyDefinitions';

// Runs the real router, transaction wrapper, and services; only the session user and the
// RequestErrors write are mocked
jest.mock('../../services/requestErrors', () => jest.fn().mockResolvedValue(1));
jest.mock('../../services/currentUser');

const { FeedbackSurveyDefinition, FeedbackSurveyQuestion } = db;

const PAGE = 'qa-dashboard';

const app = express();
app.use(express.json());
app.use('/api/admin/feedback-survey-definitions', feedbackSurveyDefinitionsRouter);

describe('admin feedback survey definitions rollback', () => {
  let existingIds: number[] = [];

  beforeAll(async () => {
    // Park any surveys already on the page so the create isn't rejected as an overlap
    const existing = await FeedbackSurveyDefinition.findAll({
      where: { pageId: PAGE, status: 'active' },
    });
    existingIds = existing.map((s) => s.id);
    if (existingIds.length) {
      await FeedbackSurveyDefinition.update({ status: 'closed' }, { where: { id: existingIds } });
    }
  });

  beforeEach(() => {
    (currentUserId as jest.Mock).mockResolvedValue(null);
  });

  afterAll(async () => {
    if (existingIds.length) {
      await FeedbackSurveyDefinition.update({ status: 'active' }, { where: { id: existingIds } });
    }
    await db.sequelize.close();
  });

  it('does not keep a survey whose question failed to save', async () => {
    const before = await FeedbackSurveyDefinition.count({ where: { pageId: PAGE } });
    const createQuestion = jest
      .spyOn(FeedbackSurveyQuestion, 'create')
      .mockRejectedValueOnce(new Error('question insert failed') as never);

    try {
      const res = await request(app)
        .post('/api/admin/feedback-survey-definitions')
        .send({ pageId: PAGE, question: 'Was this page helpful?', manualClose: true });

      expect(res.status).toBe(500);
      expect(await FeedbackSurveyDefinition.count({ where: { pageId: PAGE } })).toBe(before);
    } finally {
      createQuestion.mockRestore();
    }
  });
});
