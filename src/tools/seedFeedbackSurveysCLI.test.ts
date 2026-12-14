import db from '../models';
import seedFeedbackSurveys, { getOptions, isProductionEnvironment } from './seedFeedbackSurveysCLI';

const { FeedbackSurvey, FeedbackSurveyDefinition, User } = db;

describe('seedFeedbackSurveysCLI', () => {
  const originalUri = process.env.TTA_SMART_HUB_URI;
  let user;

  beforeAll(async () => {
    user = await User.create({
      name: 'Feedback Seed Test User',
      hsesUsername: 'feedback-seed-test-user',
      hsesUserId: 'feedback-seed-test-user',
      email: 'feedback-seed-test-user@example.com',
      homeRegionId: 1,
      lastLogin: new Date(),
    });
  });

  afterEach(() => {
    process.env.TTA_SMART_HUB_URI = originalUri;
  });

  afterAll(async () => {
    await User.destroy({ where: { id: user.id } });
    await db.sequelize.close();
  });

  describe('isProductionEnvironment', () => {
    it.each([
      ['https://ttahub.ohs.acf.hhs.gov', true],
      ['https://ttahub.ohs.acf.hhs.gov/', true],
      ['HTTPS://TTAHUB.OHS.ACF.HHS.GOV', true],
      ['https://tta-smarthub-staging.app.cloud.gov', false],
      ['http://localhost:3000', false],
      [undefined, false],
    ])('%s -> %s', (uri, expected) => {
      expect(isProductionEnvironment(uri)).toBe(expected);
    });
  });

  describe('getOptions', () => {
    it('uses defaults for missing or invalid arguments', () => {
      expect(getOptions(['node', 'cli'])).toEqual({ months: 6, rowsPerMonth: 120 });
      expect(getOptions(['node', 'cli', '-1', 'abc'])).toEqual({ months: 6, rowsPerMonth: 120 });
    });

    it('parses months and rows per month', () => {
      expect(getOptions(['node', 'cli', '2', '5.7'])).toEqual({ months: 2, rowsPerMonth: 5 });
    });
  });

  it('refuses to run in production', async () => {
    process.env.TTA_SMART_HUB_URI = 'https://ttahub.ohs.acf.hhs.gov';

    await expect(seedFeedbackSurveys({ months: 1, rowsPerMonth: 1 })).rejects.toThrow(
      'Refusing to seed dummy feedback surveys in production.'
    );
  });

  it('creates a closed survey per page and the requested responses', async () => {
    process.env.TTA_SMART_HUB_URI = 'http://localhost:3000';

    const { surveyIds, rowsInserted } = await seedFeedbackSurveys({ months: 1, rowsPerMonth: 3 });

    try {
      expect(rowsInserted).toBe(3);
      const surveys = await FeedbackSurveyDefinition.findAll({ where: { id: surveyIds } });
      expect(surveys.length).toBe(surveyIds.length);
      surveys.forEach((survey) => expect(survey.status).toBe('closed'));
      expect(await FeedbackSurvey.count({ where: { surveyId: surveyIds } })).toBe(3);
    } finally {
      // Cascades to questions and responses
      await FeedbackSurveyDefinition.destroy({ where: { id: surveyIds } });
    }
  });
});
