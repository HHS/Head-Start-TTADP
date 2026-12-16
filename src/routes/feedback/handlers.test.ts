import handleErrors from '../../lib/apiErrorHandler';
import { currentUserId } from '../../services/currentUser';
import {
  claimFeedbackSurveyCompletion,
  saveFeedbackSurveyAnswers,
} from '../../services/feedbackSurvey';
import {
  getActiveSurveyForPage,
  surveyRequestError,
} from '../../services/feedbackSurveyDefinitions';
import { getActiveSurvey, submitSurveyFeedback } from './handlers';

jest.mock('../../lib/apiErrorHandler');
jest.mock('../../services/currentUser');
jest.mock('../../services/feedbackSurvey');
jest.mock('../../services/feedbackSurveyDefinitions', () => {
  const actual = jest.requireActual('../../services/feedbackSurveyDefinitions');
  return {
    surveyRequestError: actual.surveyRequestError,
    getActiveSurveyForPage: jest.fn(),
  };
});

const claimMock = claimFeedbackSurveyCompletion as jest.Mock;
const saveAnswersMock = saveFeedbackSurveyAnswers as jest.Mock;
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
    return { json, status, response: { status, locals: { feedbackSurveySubmission: validBody } } };
  };

  const validBody = {
    surveyId: 3,
    responses: [
      { questionId: 10, response: 'yes', comment: 'Helpful' },
      { questionId: 11, response: 'no', comment: '' },
    ],
  };

  const claimedAnswers = {
    surveyId: 3,
    pageId: 'qa-dashboard',
    regionId: 1,
    submittedAt: '2026-12-16',
    responses: validBody.responses,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    currentUserIdMock.mockResolvedValue(7);
    claimMock.mockResolvedValue(claimedAnswers);
    saveAnswersMock.mockResolvedValue([]);
  });

  describe('submitSurveyFeedback', () => {
    it('claims the completion, saves the answers, and returns 201', async () => {
      const { response, status, json } = mockResponse();
      await invokeSubmitSurveyFeedback({ body: validBody }, response);

      expect(claimMock).toHaveBeenCalledWith({
        surveyId: 3,
        responses: validBody.responses,
        timestamp: expect.any(String),
        userId: 7,
      });
      expect(saveAnswersMock).toHaveBeenCalledWith(claimedAnswers, 7);
      expect(status).toHaveBeenCalledWith(201);
      expect(json).toHaveBeenCalledWith({ success: true });
    });

    it('returns the domain error status when the survey is not active', async () => {
      claimMock.mockRejectedValue(surveyRequestError('Survey is not currently active', 410));

      const { response, status, json } = mockResponse();
      await invokeSubmitSurveyFeedback({ body: validBody }, response);

      expect(status).toHaveBeenCalledWith(410);
      expect(json).toHaveBeenCalledWith({ error: 'Survey is not currently active' });
      expect(handleErrorsMock).not.toHaveBeenCalled();
    });

    it('returns 409 when the user already answered the survey', async () => {
      claimMock.mockRejectedValue(
        surveyRequestError('You have already answered this survey', 409)
      );

      const { response, status, json } = mockResponse();
      await invokeSubmitSurveyFeedback({ body: validBody }, response);

      expect(status).toHaveBeenCalledWith(409);
      expect(json).toHaveBeenCalledWith({ error: 'You have already answered this survey' });
      expect(saveAnswersMock).not.toHaveBeenCalled();
    });

    it('delegates unexpected errors to handleErrors', async () => {
      const error = new Error('db down');
      claimMock.mockRejectedValue(error);

      const request = { body: validBody };
      const { response } = mockResponse();
      await invokeSubmitSurveyFeedback(request, response);

      expect(handleErrorsMock).toHaveBeenCalledWith(request, response, error, expect.any(Object));
    });

    it('delegates a failed answer save to handleErrors', async () => {
      const error = new Error('insert failed');
      saveAnswersMock.mockRejectedValue(error);

      const request = { body: validBody };
      const { response, status } = mockResponse();
      await invokeSubmitSurveyFeedback(request, response);

      expect(status).not.toHaveBeenCalledWith(201);
      expect(handleErrorsMock).toHaveBeenCalledWith(request, response, error, expect.any(Object));
    });

    it('saves the answers and responds only once the completion has committed', async () => {
      const request: Record<string, unknown> = { body: validBody, inTransactionWrapper: true };
      const { response, status, json } = mockResponse();
      await invokeSubmitSurveyFeedback(request, response);

      expect(saveAnswersMock).not.toHaveBeenCalled();
      expect(status).not.toHaveBeenCalled();
      const callbacks = request.transactionCommittedCallbacks as (() => Promise<void>)[];
      expect(callbacks).toHaveLength(1);

      await callbacks[0]();
      expect(saveAnswersMock).toHaveBeenCalledWith(claimedAnswers, 7);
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
