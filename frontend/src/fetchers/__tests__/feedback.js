import fetchMock from 'fetch-mock';
import join from 'url-join';

import { getActiveFeedbackSurvey, submitSurveyFeedback } from '../feedback';

describe('feedback fetchers', () => {
  afterEach(() => {
    fetchMock.restore();
  });

  describe('submitSurveyFeedback', () => {
    it('posts feedback to the survey endpoint', async () => {
      const payload = { success: true, feedbackIds: [101] };
      fetchMock.post(join('/', 'api', 'feedback', 'survey'), payload);

      const response = await submitSurveyFeedback({
        surveyId: 3,
        responses: [{ questionId: 1, response: 'yes' }],
      });
      const data = await response.json();

      expect(data).toEqual(payload);
    });

    it('throws when the request fails', async () => {
      fetchMock.post(join('/', 'api', 'feedback', 'survey'), 500);

      await expect(submitSurveyFeedback({ surveyId: 3, responses: [] })).rejects.toMatchObject({
        status: 500,
      });
    });
  });

  describe('getActiveFeedbackSurvey', () => {
    it('returns the active survey and completion for a page', async () => {
      const survey = { id: 3, questions: [{ id: 1, questionText: 'Q?' }] };
      fetchMock.get('/api/feedback/survey/active?pageId=qa-dashboard', { survey, completed: true });

      const result = await getActiveFeedbackSurvey('qa-dashboard');

      expect(result).toEqual({ survey, completed: true });
    });

    it('returns a null survey when none is active', async () => {
      fetchMock.get('/api/feedback/survey/active?pageId=qa-dashboard', {
        survey: null,
        completed: false,
      });

      const result = await getActiveFeedbackSurvey('qa-dashboard');

      expect(result).toEqual({ survey: null, completed: false });
    });
  });
});
