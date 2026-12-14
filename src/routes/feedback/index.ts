import express from 'express';
import transactionWrapper from '../transactionWrapper';
import { getActiveSurvey, submitSurveyFeedback } from './handlers';
import {
  checkFeedbackSurveyFlag,
  takeSurveySubmission,
  validateSubmitSurveyFeedbackBody,
} from './middleware';

const router = express.Router();

// Runs first so no later failure can save the answers to RequestErrors
router.post('/survey', takeSurveySubmission);
router.use(checkFeedbackSurveyFlag);

router.get('/survey/active', transactionWrapper(getActiveSurvey));
router.post('/survey', validateSubmitSurveyFeedbackBody, transactionWrapper(submitSurveyFeedback));

export default router;
