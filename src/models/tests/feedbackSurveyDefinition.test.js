import db from '..';

const { FeedbackSurveyDefinition } = db;

describe('FeedbackSurveyDefinition model', () => {
  afterAll(async () => {
    await db.sequelize.close();
  });

  it('rejects an end date before the start date', async () => {
    const survey = FeedbackSurveyDefinition.build({
      pageId: 'qa-dashboard',
      startDate: '2026-12-10',
      endDate: '2026-12-09',
    });

    await expect(survey.validate()).rejects.toThrow('End date must be on or after start date');
  });

  it('allows a manual-close survey with no end date', async () => {
    const survey = FeedbackSurveyDefinition.build({
      pageId: 'qa-dashboard',
      startDate: '2026-12-10',
      endDate: null,
    });

    await expect(survey.validate()).resolves.toBeDefined();
  });

  it('allows a same-day survey', async () => {
    const survey = FeedbackSurveyDefinition.build({
      pageId: 'qa-dashboard',
      startDate: '2026-12-10',
      endDate: '2026-12-10',
    });

    await expect(survey.validate()).resolves.toBeDefined();
  });
});
