import type { NextFunction, Request, Response } from 'express';
import httpCodes from 'http-codes';
import handleErrors from '../../lib/apiErrorHandler';
import feedbackSurveySchema from '../../models/schemas/feedbackSurvey';
import UserPolicy from '../../policies/user';
import { currentUserId } from '../../services/currentUser';
import { userById } from '../../services/users';

// Not checked during the admin-only pilot; kept for the wider rollout
export const FEEDBACK_SURVEY_FLAG = 'feedback_survey';

const logContext = { namespace: 'MIDDLEWARE:FEEDBACK-SURVEY' };

/**
 * Surveys are an admin-only pilot: users with the feedback_survey flag but no admin permission
 * are refused. When the pilot widens, check policy.canSeeBehindFeatureFlag(FEEDBACK_SURVEY_FLAG).
 */
export async function checkFeedbackSurveyAccess(req: Request, res: Response, next: NextFunction) {
  try {
    const user = await userById(await currentUserId(req, res));
    const policy = new UserPolicy({
      permissions: user?.permissions ?? [],
      flags: user?.flags ?? [],
    });
    if (!user || !policy.isAdmin()) {
      return res.sendStatus(httpCodes.FORBIDDEN);
    }
  } catch (error) {
    return handleErrors(req, res, error, logContext);
  }

  return next();
}

export function validateSubmitSurveyFeedbackBody(_req: Request, res: Response, next: NextFunction) {
  const { error, value } = feedbackSurveySchema.validate(res.locals.feedbackSurveySubmission, {
    abortEarly: true,
    allowUnknown: false,
  });

  if (error) {
    return res.status(httpCodes.BAD_REQUEST).json({
      error: error.message,
    });
  }

  res.locals.feedbackSurveySubmission = value;
  return next();
}
