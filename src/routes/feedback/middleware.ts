import type { NextFunction, Request, Response } from 'express';
import httpCodes from 'http-codes';
import handleErrors from '../../lib/apiErrorHandler';
import feedbackSurveySchema from '../../models/schemas/feedbackSurvey';
import UserPolicy from '../../policies/user';
import { currentUserId } from '../../services/currentUser';
import { userById } from '../../services/users';

export const FEEDBACK_SURVEY_FLAG = 'feedback_survey';

const logContext = { namespace: 'MIDDLEWARE:FEEDBACK-SURVEY' };

export async function checkFeedbackSurveyFlag(req: Request, res: Response, next: NextFunction) {
  try {
    const user = await userById(await currentUserId(req, res));
    const policy = new UserPolicy({ permissions: user?.permissions ?? [], flags: user?.flags ?? [] });
    if (!user || !policy.canSeeBehindFeatureFlag(FEEDBACK_SURVEY_FLAG)) {
      return res.sendStatus(httpCodes.FORBIDDEN);
    }
  } catch (error) {
    return handleErrors(req, res, error, logContext);
  }

  return next();
}

/**
 * Answers are anonymous, but error handling saves req.body to RequestErrors. Move the submission
 * to res.locals before anything else on the route runs (flag check, transaction setup, commit),
 * leaving only the survey id on req.body.
 */
export function takeSurveySubmission(req: Request, res: Response, next: NextFunction) {
  const submission = req.body ?? {};
  res.locals.surveySubmission = submission;
  req.body = Number.isInteger(submission.surveyId) ? { surveyId: submission.surveyId } : {};
  return next();
}

export function validateSubmitSurveyFeedbackBody(req: Request, res: Response, next: NextFunction) {
  const { error, value } = feedbackSurveySchema.validate(res.locals.surveySubmission, {
    abortEarly: true,
    allowUnknown: false,
  });

  if (error) {
    return res.status(httpCodes.BAD_REQUEST).json({
      error: error.message,
    });
  }

  res.locals.surveySubmission = value;
  return next();
}
