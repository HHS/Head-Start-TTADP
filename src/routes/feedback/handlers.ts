import type { Request, Response } from 'express';
import httpCodes from 'http-codes';
import handleErrors from '../../lib/apiErrorHandler';
import { respondWithServiceError } from '../../lib/serviceError';
import { currentUserId } from '../../services/currentUser';
import saveFeedbackSurveyService, { type SurveyAnswerInput } from '../../services/feedbackSurvey';
import { getActiveSurveyForPage } from '../../services/feedbackSurveyDefinitions';
import { respondOnceCommitted } from '../transactionWrapper';

const namespace = 'SERVICE:FEEDBACK-SURVEY';
const logContext = { namespace };

type FeedbackBody = {
  surveyId: number;
  responses: SurveyAnswerInput[];
};

/**
 * Error handling saves the error to RequestErrors. A database error carries the failed SQL and
 * its parameters (the answers), so keep only its name and message.
 */
function withoutQueryDetails(error: unknown) {
  const original = error as Error;
  const redacted = new Error(original?.message || 'Failed to save feedback survey');
  redacted.name = original?.name || redacted.name;
  return redacted;
}

export async function submitSurveyFeedback(req: Request, res: Response) {
  try {
    // takeSurveySubmission moved the answers off req.body so error logs can't store them
    const { surveyId, responses } = res.locals.surveySubmission as FeedbackBody;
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
    if (respondWithServiceError(res, error)) {
      return;
    }
    return handleErrors(req, res, withoutQueryDetails(error), logContext);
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
