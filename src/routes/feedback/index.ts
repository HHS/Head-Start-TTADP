import express from 'express';
import transactionWrapper from '../transactionWrapper';
import { getActiveSurvey, submitSurveyFeedback } from './handlers';
import { checkFeedbackSurveyAccess, validateSubmitSurveyFeedbackBody } from './middleware';

const router = express.Router();

router.post('/survey', (req, res, next) => {
  res.locals.feedbackSurveySubmission = req.body;
  req.body = '[REDACTED]';
  next();
});

// Error logging never stores this route's body; see ANONYMOUS_BODY_REQUESTS in apiErrorHandler
router.use(checkFeedbackSurveyAccess);

router.get('/survey/active', transactionWrapper(getActiveSurvey));
router.post('/survey', validateSubmitSurveyFeedbackBody, transactionWrapper(submitSurveyFeedback));

export default router;
