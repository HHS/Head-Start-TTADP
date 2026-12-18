import { DECIMAL_BASE } from '@ttahub/common';
import express, { type Request, type Response } from 'express';
import httpCodes from 'http-codes';
import handleErrors from '../../lib/apiErrorHandler';
import { respondWithServiceError } from '../../lib/serviceError';
import {
  createSurveyDefinitionSchema,
  surveyDateRangeSchema,
} from '../../models/schemas/feedbackSurvey';
import { currentUserId } from '../../services/currentUser';
import {
  closeSurveyDefinition,
  createSurveyDefinition,
  listSurveyDefinitions,
  reopenSurveyDefinition,
} from '../../services/feedbackSurveyDefinitions';
import transactionWrapper, { respondOnceCommitted } from '../transactionWrapper';

const namespace = 'ADMIN:FEEDBACK-SURVEY-DEFINITIONS';
const logContext = { namespace };

function parseSurveyId(req: Request) {
  const surveyId = parseInt(req.params.surveyId, DECIMAL_BASE);
  return Number.isInteger(surveyId) && surveyId > 0 ? surveyId : null;
}

export async function listDefinitions(req: Request, res: Response) {
  try {
    const surveys = await listSurveyDefinitions();
    return res.status(httpCodes.OK).json(surveys);
  } catch (err) {
    if (respondWithServiceError(res, err)) {
      return;
    }
    return handleErrors(req, res, err, logContext);
  }
}

export async function createDefinition(req: Request, res: Response) {
  try {
    const { error, value } = createSurveyDefinitionSchema.validate(req.body, {
      allowUnknown: false,
    });
    if (error) {
      return res.status(httpCodes.BAD_REQUEST).json({ error: error.message });
    }

    const userId = await currentUserId(req, res);
    const survey = await createSurveyDefinition(value, userId);
    return respondOnceCommitted(req, () => res.status(httpCodes.CREATED).json(survey));
  } catch (err) {
    if (respondWithServiceError(res, err)) {
      return;
    }
    return handleErrors(req, res, err, logContext);
  }
}

export async function closeDefinition(req: Request, res: Response) {
  try {
    const surveyId = parseSurveyId(req);
    if (!surveyId) {
      return res.status(httpCodes.BAD_REQUEST).json({ error: 'Invalid survey id' });
    }

    const survey = await closeSurveyDefinition(surveyId);
    return respondOnceCommitted(req, () => res.status(httpCodes.OK).json(survey));
  } catch (err) {
    if (respondWithServiceError(res, err)) {
      return;
    }
    return handleErrors(req, res, err, logContext);
  }
}

export async function reopenDefinition(req: Request, res: Response) {
  try {
    const surveyId = parseSurveyId(req);
    if (!surveyId) {
      return res.status(httpCodes.BAD_REQUEST).json({ error: 'Invalid survey id' });
    }

    const { error, value } = surveyDateRangeSchema.validate(req.body, { allowUnknown: false });
    if (error) {
      return res.status(httpCodes.BAD_REQUEST).json({ error: error.message });
    }

    const survey = await reopenSurveyDefinition(surveyId, value);
    return respondOnceCommitted(req, () => res.status(httpCodes.OK).json(survey));
  } catch (err) {
    if (respondWithServiceError(res, err)) {
      return;
    }
    return handleErrors(req, res, err, logContext);
  }
}

const router = express.Router();

router.get('/', transactionWrapper(listDefinitions));
router.post('/', transactionWrapper(createDefinition));
router.put('/:surveyId/close', transactionWrapper(closeDefinition));
router.put('/:surveyId/reopen', transactionWrapper(reopenDefinition));

export default router;
