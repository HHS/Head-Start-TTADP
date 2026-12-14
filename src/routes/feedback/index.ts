import express from 'express';
import transactionWrapper from '../transactionWrapper';
import { getActiveSurvey, submitSurveyFeedback } from './handlers';
import { checkFeedbackSurveyFlag, validateSubmitSurveyFeedbackBody } from './middleware';

const router = express.Router();

router.use(checkFeedbackSurveyFlag);

router.get('/survey/active', transactionWrapper(getActiveSurvey));
router.post('/survey', validateSubmitSurveyFeedbackBody, transactionWrapper(submitSurveyFeedback));

export default router;
