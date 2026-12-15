import handleErrors from '../../lib/apiErrorHandler';
import SCOPES from '../../middleware/scopeConstants';
import { currentUserId } from '../../services/currentUser';
import { userById } from '../../services/users';
import { checkFeedbackSurveyAccess, validateSubmitSurveyFeedbackBody } from './middleware';

jest.mock('../../lib/apiErrorHandler');
jest.mock('../../services/currentUser');
jest.mock('../../services/users');

const currentUserIdMock = currentUserId as jest.Mock;
const userByIdMock = userById as jest.Mock;
const handleErrorsMock = handleErrors as jest.Mock;

const mockResponse = () => {
  const json = jest.fn();
  const status = jest.fn(() => ({ json }));
  const sendStatus = jest.fn();
  return { json, status, sendStatus, response: { status, sendStatus } };
};

describe('feedback middleware', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    currentUserIdMock.mockResolvedValue(7);
  });

  describe('checkFeedbackSurveyAccess', () => {
    const run = async () => {
      const { response, sendStatus } = mockResponse();
      const next = jest.fn();
      await checkFeedbackSurveyAccess({} as never, response as never, next);
      return { sendStatus, next };
    };

    it('returns 403 for non-admins', async () => {
      userByIdMock.mockResolvedValue({ id: 7, flags: [], permissions: [] });
      const { sendStatus, next } = await run();

      expect(sendStatus).toHaveBeenCalledWith(403);
      expect(next).not.toHaveBeenCalled();
    });

    it('returns 403 when the user is not found', async () => {
      userByIdMock.mockResolvedValue(null);
      const { sendStatus, next } = await run();

      expect(sendStatus).toHaveBeenCalledWith(403);
      expect(next).not.toHaveBeenCalled();
    });

    it('returns 403 for non-admins with the feedback_survey flag during the admin-only pilot', async () => {
      userByIdMock.mockResolvedValue({ id: 7, flags: ['feedback_survey'], permissions: [] });
      const { sendStatus, next } = await run();

      expect(sendStatus).toHaveBeenCalledWith(403);
      expect(next).not.toHaveBeenCalled();
    });

    it('calls next for admins without the flag', async () => {
      userByIdMock.mockResolvedValue({
        id: 7,
        flags: [],
        permissions: [{ regionId: 14, scopeId: SCOPES.ADMIN }],
      });
      const { next } = await run();

      expect(next).toHaveBeenCalled();
    });

    it('delegates lookup errors to handleErrors', async () => {
      const error = new Error('boom');
      userByIdMock.mockRejectedValue(error);
      const { next } = await run();

      expect(handleErrorsMock).toHaveBeenCalledWith(
        {},
        expect.any(Object),
        error,
        expect.any(Object)
      );
      expect(next).not.toHaveBeenCalled();
    });
  });

  describe('validateSubmitSurveyFeedbackBody', () => {
    const validBody = {
      surveyId: 3,
      responses: [
        { questionId: 10, response: 'yes', comment: 'Helpful' },
        { questionId: 11, response: 'no' },
      ],
    };

    const runValidation = (body: unknown) => {
      const { response, status, json } = mockResponse();
      const next = jest.fn();
      const locals = { feedbackSurveySubmission: body };
      validateSubmitSurveyFeedbackBody({} as never, { ...response, locals } as never, next);
      return { locals, status, json, next };
    };

    it('passes valid bodies through with defaults applied', () => {
      const { locals, next, status } = runValidation(validBody);

      expect(status).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalled();
      expect((locals.feedbackSurveySubmission as typeof validBody).responses[1]).toEqual({
        questionId: 11,
        response: 'no',
        comment: '',
      });
    });

    it('rejects a missing surveyId', () => {
      const { status, next } = runValidation({ responses: validBody.responses });

      expect(status).toHaveBeenCalledWith(400);
      expect(next).not.toHaveBeenCalled();
    });

    it('rejects responses other than yes or no', () => {
      const { status, json } = runValidation({
        surveyId: 3,
        responses: [{ questionId: 10, response: 'maybe' }],
      });

      expect(status).toHaveBeenCalledWith(400);
      expect(json).toHaveBeenCalledWith({
        error: 'Response must be one of yes or no for yes/no surveys',
      });
    });

    it('rejects duplicate answers to the same question', () => {
      const { status } = runValidation({
        surveyId: 3,
        responses: [
          { questionId: 10, response: 'yes' },
          { questionId: 10, response: 'no' },
        ],
      });

      expect(status).toHaveBeenCalledWith(400);
    });

    it('rejects comments longer than 140 characters', () => {
      const { status } = runValidation({
        surveyId: 3,
        responses: [{ questionId: 10, response: 'yes', comment: 'x'.repeat(141) }],
      });

      expect(status).toHaveBeenCalledWith(400);
    });

    it('rejects client-supplied timestamps', () => {
      const { status, json } = runValidation({
        ...validBody,
        timestamp: '2020-01-01T00:00:00.000Z',
      });

      expect(status).toHaveBeenCalledWith(400);
      expect(json).toHaveBeenCalledWith({ error: '"timestamp" is not allowed' });
    });
  });
});
