import type { Request, Response } from 'express';
import httpCodes from 'http-codes';
import handleErrors from '../../lib/apiErrorHandler';
import { currentUserId } from '../../services/currentUser';
import saveFeedbackSurveyService, {
  markFeedbackSurveyCompleted,
  type SurveyAnswerInput,
} from '../../services/feedbackSurvey';
import { FeedbackSurveyDefinitionError, getActiveSurveyForPage } from '../../services/feedbackSurveyDefinitions';

const namespace = 'SERVICE:FEEDBACK-SURVEY';
const logContext = { namespace };

type FeedbackBody = {
  surveyId: number;
  responses: SurveyAnswerInput[];
};

export async function submitSurveyFeedback(req: Request, res: Response) {
  try {
    const { surveyId, responses } = req.body as FeedbackBody;
    const userId = await currentUserId(req, res);

    // Submission time is always set server-side so clients cannot skew survey analytics
    const submittedAt = new Date().toISOString();

    const { survey, feedback } = await saveFeedbackSurveyService({
      surveyId,
      responses,
      timestamp: submittedAt,
      userId,
    });

    await markFeedbackSurveyCompleted({
      surveyId: survey.id,
      pageId: survey.pageId,
      userId,
      timestamp: submittedAt,
    });

    return res.status(httpCodes.CREATED).json({
      success: true,
      feedbackIds: feedback.map((f) => f.id),
    });
  } catch (error) {
    if (error instanceof FeedbackSurveyDefinitionError) {
      return res.status(error.status).json({ error: error.message });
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
