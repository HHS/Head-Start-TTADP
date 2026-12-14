import handleErrors from '../../lib/apiErrorHandler';
import { currentUserId } from '../../services/currentUser';
import saveFeedbackSurveyService from '../../services/feedbackSurvey';
import {
  FeedbackSurveyDefinitionError,
  getActiveSurveyForPage,
} from '../../services/feedbackSurveyDefinitions';
import { getActiveSurvey, submitSurveyFeedback } from './handlers';

jest.mock('../../lib/apiErrorHandler');
jest.mock('../../services/currentUser');
jest.mock('../../services/feedbackSurvey');
jest.mock('../../services/feedbackSurveyDefinitions', () => {
  const actual = jest.requireActual('../../services/feedbackSurveyDefinitions');
  return {
    FeedbackSurveyDefinitionError: actual.FeedbackSurveyDefinitionError,
    getActiveSurveyForPage: jest.fn(),
  };
});

const saveFeedbackSurveyServiceMock = saveFeedbackSurveyService as jest.Mock;
const getActiveSurveyForPageMock = getActiveSurveyForPage as jest.Mock;
const currentUserIdMock = currentUserId as jest.Mock;
const handleErrorsMock = handleErrors as jest.Mock;

describe('Feedback handlers', () => {
  const invokeSubmitSurveyFeedback = async (request: unknown, response: unknown) =>
    submitSurveyFeedback(request as never, response as never);
  const invokeGetActiveSurvey = async (request: unknown, response: unknown) =>
    getActiveSurvey(request as never, response as never);

  const mockResponse = () => {
    const json = jest.fn();
    const status = jest.fn(() => ({ json }));
    return { json, status, response: { status } };
  };

  const validBody = {
    surveyId: 3,
    responses: [
      { questionId: 10, response: 'yes', comment: 'Helpful' },
      { questionId: 11, response: 'no', comment: '' },
    ],
  };

  beforeEach(() => {
    jest.clearAllMocks();
    currentUserIdMock.mockResolvedValue(7);
  });

  describe('submitSurveyFeedback', () => {
    it('saves answers, marks the survey complete, and returns 201', async () => {
      saveFeedbackSurveyServiceMock.mockResolvedValue({
        survey: { id: 3, pageId: 'qa-dashboard' },
        feedback: [{ id: 100 }, { id: 101 }],
      });

      const { response, status, json } = mockResponse();
      await invokeSubmitSurveyFeedback({ body: validBody }, response);

      expect(saveFeedbackSurveyServiceMock).toHaveBeenCalledWith({
        surveyId: 3,
        responses: validBody.responses,
        timestamp: expect.any(String),
        userId: 7,
      });
      expect(status).toHaveBeenCalledWith(201);
      expect(json).toHaveBeenCalledWith({ success: true });
    });

    it('returns the domain error status when the survey is not active', async () => {
      saveFeedbackSurveyServiceMock.mockRejectedValue(
        new FeedbackSurveyDefinitionError('Survey is not currently active')
      );

      const { response, status, json } = mockResponse();
      await invokeSubmitSurveyFeedback({ body: validBody }, response);

      expect(status).toHaveBeenCalledWith(400);
      expect(json).toHaveBeenCalledWith({ error: 'Survey is not currently active' });
      expect(handleErrorsMock).not.toHaveBeenCalled();
    });

    it('returns 409 when the user already answered the survey', async () => {
      saveFeedbackSurveyServiceMock.mockRejectedValue(
        new FeedbackSurveyDefinitionError('You have already answered this survey', 409)
      );

      const { response, status, json } = mockResponse();
      await invokeSubmitSurveyFeedback({ body: validBody }, response);

      expect(status).toHaveBeenCalledWith(409);
      expect(json).toHaveBeenCalledWith({ error: 'You have already answered this survey' });
    });

    it('keeps answers and SQL out of the error it hands to handleErrors', async () => {
      const error = Object.assign(new Error('db down'), {
        name: 'SequelizeDatabaseError',
        sql: 'INSERT INTO "FeedbackSurveys" ...',
        parameters: ['Helpful'],
      });
      saveFeedbackSurveyServiceMock.mockRejectedValue(error);

      const request = { body: validBody };
      const { response } = mockResponse();
      await invokeSubmitSurveyFeedback(request, response);

      expect(request.body).toEqual({ surveyId: 3 });
      const [, , logged] = handleErrorsMock.mock.calls[0];
      expect(logged).toBeInstanceOf(Error);
      expect(logged.message).toBe('db down');
      expect(logged.name).toBe('SequelizeDatabaseError');
      expect(logged).not.toHaveProperty('sql');
      expect(logged).not.toHaveProperty('parameters');
    });

    it('responds only once the transaction has committed', async () => {
      saveFeedbackSurveyServiceMock.mockResolvedValue({ survey: { id: 3 }, feedback: [] });

      const request: Record<string, unknown> = { body: validBody, inTransactionWrapper: true };
      const { response, status, json } = mockResponse();
      await invokeSubmitSurveyFeedback(request, response);

      expect(status).not.toHaveBeenCalled();
      const callbacks = request.transactionCommittedCallbacks as (() => void)[];
      expect(callbacks).toHaveLength(1);

      callbacks[0]();
      expect(status).toHaveBeenCalledWith(201);
      expect(json).toHaveBeenCalledWith({ success: true });
    });
  });

  describe('getActiveSurvey', () => {
    it('returns 400 when pageId is missing', async () => {
      const { response, status } = mockResponse();
      await invokeGetActiveSurvey({ query: {} }, response);

      expect(status).toHaveBeenCalledWith(400);
      expect(getActiveSurveyForPageMock).not.toHaveBeenCalled();
    });

    it('returns 400 when pageId is not a string', async () => {
      const { response, status } = mockResponse();
      await invokeGetActiveSurvey({ query: { pageId: ['a', 'b'] } }, response);

      expect(status).toHaveBeenCalledWith(400);
    });

    it('returns the active survey and completion status', async () => {
      const survey = {
        id: 3,
        pageId: 'qa-dashboard',
        questions: [{ id: 10, questionText: 'Q?', order: 1 }],
      };
      getActiveSurveyForPageMock.mockResolvedValue({ survey, completed: true });

      const { response, status, json } = mockResponse();
      await invokeGetActiveSurvey({ query: { pageId: 'qa-dashboard' } }, response);

      expect(getActiveSurveyForPageMock).toHaveBeenCalledWith('qa-dashboard', 7);
      expect(status).toHaveBeenCalledWith(200);
      expect(json).toHaveBeenCalledWith({ pageId: 'qa-dashboard', survey, completed: true });
    });

    it('delegates unexpected errors to handleErrors', async () => {
      const error = new Error('boom');
      getActiveSurveyForPageMock.mockRejectedValue(error);

      const request = { query: { pageId: 'qa-dashboard' } };
      const { response } = mockResponse();
      await invokeGetActiveSurvey(request, response);

      expect(handleErrorsMock).toHaveBeenCalledWith(request, response, error, expect.any(Object));
    });
  });
});
