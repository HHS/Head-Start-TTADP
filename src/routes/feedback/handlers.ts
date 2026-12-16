import type { Request, Response } from 'express';
import httpCodes from 'http-codes';
import handleErrors from '../../lib/apiErrorHandler';
import { respondWithServiceError } from '../../lib/serviceError';
import { currentUserId } from '../../services/currentUser';
import {
  claimFeedbackSurveyCompletion,
  type SurveyAnswerInput,
  saveFeedbackSurveyAnswers,
} from '../../services/feedbackSurvey';
import { getActiveSurveyForPage } from '../../services/feedbackSurveyDefinitions';
import { respondOnceCommitted } from '../transactionWrapper';

const namespace = 'SERVICE:FEEDBACK-SURVEY';
const logContext = { namespace };

type FeedbackBody = {
  surveyId: number;
  responses: SurveyAnswerInput[];
};

export async function submitSurveyFeedback(req: Request, res: Response) {
  try {
    const { surveyId, responses } = res.locals.feedbackSurveySubmission as FeedbackBody;
    const userId = await currentUserId(req, res);

    // Submission time is always set server-side so clients cannot skew survey analytics
    const submittedAt = new Date().toISOString();

    // Records the user's completion; rejects a second submission with a 409
    const answers = await claimFeedbackSurveyCompletion({
      surveyId,
      responses,
      timestamp: submittedAt,
      userId,
    });

    // The answers are saved in their own transaction once the completion has committed, so
    // nothing in the database ties them to the user. A failure there is handled by
    // transactionWrapper, after saveFeedbackSurveyAnswers has released the completion.
    return await respondOnceCommitted(req, async () => {
      await saveFeedbackSurveyAnswers(answers, userId);
      res.status(httpCodes.CREATED).json({ success: true });
    });
  } catch (error) {
    if (respondWithServiceError(res, error)) {
      return;
    }
    return handleErrors(req, res, error, logContext);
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
