import type { Request, Response } from 'express';
import httpCodes from 'http-codes';
import handleErrors from '../../lib/apiErrorHandler';
import { currentUserId } from '../../services/currentUser';
import saveFeedbackSurveyService, { type SurveyAnswerInput } from '../../services/feedbackSurvey';
import {
  FeedbackSurveyDefinitionError,
  getActiveSurveyForPage,
} from '../../services/feedbackSurveyDefinitions';
import { respondOnceCommitted } from '../transactionWrapper';

const namespace = 'SERVICE:FEEDBACK-SURVEY';
const logContext = { namespace };

type FeedbackBody = {
  surveyId: number;
  responses: SurveyAnswerInput[];
};

/**
 * Error handling saves the request body and the failed query to RequestErrors. Answers are
 * anonymous, so keep only the survey id and an error without the SQL or its parameters.
 */
function withoutAnswers(req: Request, error: unknown) {
  req.body = { surveyId: (req.body as Partial<FeedbackBody>)?.surveyId };
  const original = error as Error;
  const redacted = new Error(original?.message || 'Failed to save feedback survey');
  redacted.name = original?.name || redacted.name;
  return redacted;
}

export async function submitSurveyFeedback(req: Request, res: Response) {
  try {
    const { surveyId, responses } = req.body as FeedbackBody;
    const userId = await currentUserId(req, res);

    // Submission time is always set server-side so clients cannot skew survey analytics
    const submittedAt = new Date().toISOString();

    // Also records the user's completion; rejects a second submission with a 409
    await saveFeedbackSurveyService({
      surveyId,
      responses,
      timestamp: submittedAt,
      userId,
    });

    return respondOnceCommitted(req, () => res.status(httpCodes.CREATED).json({ success: true }));
  } catch (error) {
    if (error instanceof FeedbackSurveyDefinitionError) {
      return res.status(error.status).json({ error: error.message });
    }
    return handleErrors(req, res, withoutAnswers(req, error), logContext);
  }
}

export async function getActiveSurvey(req: Request, res: Response) {
  try {
    const { pageId } = req.query;

    if (!pageId || typeof pageId !== 'string') {
      return res.status(httpCodes.BAD_REQUEST).json({
        error: 'Missing required query parameter: pageId is required',
      });
    }

    const userId = await currentUserId(req, res);
    const { survey, completed } = await getActiveSurveyForPage(pageId, userId);

    return res.status(httpCodes.OK).json({
      pageId,
      survey,
      completed,
    });
  } catch (error) {
    return handleErrors(req, res, error, logContext);
  }
}
