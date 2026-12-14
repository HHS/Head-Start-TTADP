import express, { type Request, type Response } from 'express';
import httpCodes from 'http-codes';
import { handleError } from '../../lib/apiErrorHandler';
import { feedbackSurveyResponsesQuerySchema } from '../../models/schemas/feedbackSurvey';
import {
  getFeedbackSurveySummary,
  getFeedbackSurveys,
  getFeedbackSurveysCsv,
} from '../../services/feedbackSurvey';
import transactionWrapper from '../transactionWrapper';

const namespace = 'ADMIN:FEEDBACK_SURVEY';
const logContext = { namespace };

function validateQuery(req: Request, res: Response) {
  const { error, value } = feedbackSurveyResponsesQuerySchema.validate(req.query, {
    allowUnknown: false,
  });
  if (error) {
    res.status(httpCodes.BAD_REQUEST).json({ error: error.message });
    return null;
  }
  return value;
}

export async function listFeedbackSurveys(req: Request, res: Response) {
  try {
    const query = validateQuery(req, res);
    if (!query) {
      return;
    }

    const { format, ...filters } = query;

    if (format === 'csv') {
      res.type('text/csv');
      res.send(await getFeedbackSurveysCsv(filters));
      return;
    }

    const { rows, count } = await getFeedbackSurveys(filters);
    res.status(httpCodes.OK).json({ rows, total: count });
  } catch (err) {
    await handleError(req, res, err, logContext);
  }
}

export async function feedbackSurveySummary(req: Request, res: Response) {
  try {
    const query = validateQuery(req, res);
    if (!query) {
      return;
    }

    const { format, sortBy, sortDir, limit, offset, ...filters } = query;
    res.status(httpCodes.OK).json(await getFeedbackSurveySummary(filters));
  } catch (err) {
    await handleError(req, res, err, logContext);
  }
}

const router = express.Router();

router.get('/', transactionWrapper(listFeedbackSurveys));
router.get('/summary', transactionWrapper(feedbackSurveySummary));

export default router;
