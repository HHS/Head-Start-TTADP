import {
  TTA_REQUEST_MAX_ASSIGNED_STAFF,
  TTA_REQUEST_ORIGINATORS,
  TTA_REQUEST_REVIEW_STATUSES,
} from '@ttahub/common';
import type { NextFunction, Request, Response } from 'express';
import { convert } from 'html-to-text';
import httpCodes from 'http-codes';
import Joi from 'joi';
import { auditLogger } from '../../logger';

const errorMessage = 'Received malformed request body';
const queryErrorMessage = 'Received malformed request query';

/**
 * A draft is saved as it stands, so nothing is required beyond the region a new request
 * belongs to. Unknown keys, including the id, status and creator a client might echo back,
 * are stripped rather than rejected; malformed known keys get a 400.
 *
 * convert:false so a "5" is rejected rather than quietly stored as 5.
 */
const validationOptions = {
  abortEarly: false,
  allowUnknown: true,
  stripUnknown: true,
  convert: false,
};

const looseString = Joi.string().allow('', null);
const nullableId = Joi.number().integer().positive().allow(null);

const citationSchema = Joi.object({
  citation: Joi.string().min(1).required(),
  findingType: looseString,
});

const ttaRequestBodySchema = Joi.object({
  recipientId: nullableId,
  grantIds: Joi.array().items(Joi.number().integer().positive()).unique(),
  recipientAware: Joi.boolean().allow(null),
  originator: Joi.string()
    .valid(...TTA_REQUEST_ORIGINATORS)
    .allow(null),
  goalTemplateId: nullableId,
  citations: Joi.array().items(citationSchema).unique('citation'),
  context: looseString,
  creatorNotes: looseString,
  reviewerId: nullableId,
});

// the region is chosen once, when the request is created
export const createTtaRequestBodySchema = ttaRequestBodySchema.keys({
  regionId: Joi.number().integer().positive().required(),
});

export const updateTtaRequestBodySchema = ttaRequestBodySchema.keys({
  regionId: Joi.any().strip(),
});

const requiredId = Joi.number().integer().positive().required();

/**
 * Rich text that has to say something. The markup of an empty editor, such as
 * "<p></p>\n" or "<p><br></p>", is never blank itself, so its text is checked instead;
 * the HTML is what gets stored.
 */
const requiredRichText = Joi.string()
  .required()
  .custom((value, helpers) => (/\S/.test(convert(value)) ? value : helpers.error('any.invalid')))
  .messages({ 'any.invalid': '{{#label}} must have text' });

/**
 * Submitting saves the request as it stands, so it takes the same body as a save,
 * but everything the form requires has to be there.
 */
export const submitTtaRequestBodySchema = updateTtaRequestBodySchema.keys({
  recipientId: requiredId,
  grantIds: Joi.array().items(Joi.number().integer().positive()).unique().min(1).required(),
  recipientAware: Joi.boolean().required(),
  originator: Joi.string()
    .valid(...TTA_REQUEST_ORIGINATORS)
    .required(),
  goalTemplateId: requiredId,
  context: requiredRichText,
  reviewerId: requiredId,
});

// the regional team members the reviewer assigns, no more than the limit
const assignedStaffIds = Joi.array()
  .items(Joi.number().integer().positive())
  .unique()
  .max(TTA_REQUEST_MAX_ASSIGNED_STAFF);

// the reviewer and approving COR send the request back, send it on or approve it, or decline it
const reviewStatus = Joi.string()
  .valid(...Object.values(TTA_REQUEST_REVIEW_STATUSES))
  .required();

/**
 * The reviewer sends the request back for changes, on to an approving COR, or declines it, with
 * an optional note. Staff must be assigned to send it on, and the approving COR is only sent
 * with it.
 */
export const reviewTtaRequestBodySchema = Joi.object({
  status: reviewStatus,
  note: looseString,
  // sending the request back for changes can leave staff for a later review, and declining it
  // needs none
  assignedStaffIds: Joi.when('status', {
    is: TTA_REQUEST_REVIEW_STATUSES.APPROVED,
    then: assignedStaffIds.min(1).required(),
    otherwise: assignedStaffIds.default([]),
  }),
  approverId: Joi.when('status', {
    is: TTA_REQUEST_REVIEW_STATUSES.APPROVED,
    then: requiredId,
    otherwise: Joi.forbidden(),
  }),
});

/**
 * The approving COR approves the request, sends it back to its reviewer or declines it, with an
 * optional note
 */
export const approveTtaRequestBodySchema = Joi.object({
  status: reviewStatus,
  note: looseString,
});

/**
 * The approving COR approves the requests they selected at once, without a note
 */
export const batchApproveTtaRequestsBodySchema = Joi.object({
  ids: Joi.array().items(Joi.number().integer().positive()).unique().min(1).required(),
});

/**
 * The list endpoints' filters come from the URL, so the regions are checked to be ids before
 * they reach a query. A query string's values arrive as strings, so these are converted, and a
 * single region is read as a list of one. Topics the lists don't filter on are dropped.
 */
const regionIds = Joi.array().items(Joi.number().integer().positive()).single();

export const ttaRequestListQuerySchema = Joi.object({
  'region.in': regionIds,
  'region.nin': regionIds,
});

const listQueryValidationOptions = {
  abortEarly: false,
  allowUnknown: true,
  stripUnknown: true,
  convert: true,
};

export function checkTtaRequestListQuery(req: Request, res: Response, next: NextFunction) {
  const { error, value } = ttaRequestListQuerySchema.validate(
    req.query,
    listQueryValidationOptions
  );

  if (error) {
    const msg = `${queryErrorMessage}: ${error.message}`;
    auditLogger.error(msg);
    return res.status(httpCodes.BAD_REQUEST).send(msg);
  }

  req.query = value;
  return next();
}

export function checkCreateTtaRequestBody(req: Request, res: Response, next: NextFunction) {
  const { error, value } = createTtaRequestBodySchema.validate(req.body, validationOptions);

  if (error) {
    const msg = `${errorMessage}: ${error.message}`;
    auditLogger.error(msg);
    return res.status(httpCodes.BAD_REQUEST).send(msg);
  }

  req.body = value;
  return next();
}

export function checkUpdateTtaRequestBody(req: Request, res: Response, next: NextFunction) {
  const { error, value } = updateTtaRequestBodySchema.validate(req.body, validationOptions);

  if (error) {
    const msg = `${errorMessage}: ${error.message}`;
    auditLogger.error(msg);
    return res.status(httpCodes.BAD_REQUEST).send(msg);
  }

  req.body = value;
  return next();
}

export function checkSubmitTtaRequestBody(req: Request, res: Response, next: NextFunction) {
  const { error, value } = submitTtaRequestBodySchema.validate(req.body, validationOptions);

  if (error) {
    const msg = `${errorMessage}: ${error.message}`;
    auditLogger.error(msg);
    return res.status(httpCodes.BAD_REQUEST).send(msg);
  }

  req.body = value;
  return next();
}

export function checkReviewTtaRequestBody(req: Request, res: Response, next: NextFunction) {
  const { error, value } = reviewTtaRequestBodySchema.validate(req.body, validationOptions);

  if (error) {
    const msg = `${errorMessage}: ${error.message}`;
    auditLogger.error(msg);
    return res.status(httpCodes.BAD_REQUEST).send(msg);
  }

  req.body = value;
  return next();
}

export function checkApproveTtaRequestBody(req: Request, res: Response, next: NextFunction) {
  const { error, value } = approveTtaRequestBodySchema.validate(req.body, validationOptions);

  if (error) {
    const msg = `${errorMessage}: ${error.message}`;
    auditLogger.error(msg);
    return res.status(httpCodes.BAD_REQUEST).send(msg);
  }

  req.body = value;
  return next();
}

export function checkBatchApproveTtaRequestsBody(req: Request, res: Response, next: NextFunction) {
  const { error, value } = batchApproveTtaRequestsBodySchema.validate(req.body, validationOptions);

  if (error) {
    const msg = `${errorMessage}: ${error.message}`;
    auditLogger.error(msg);
    return res.status(httpCodes.BAD_REQUEST).send(msg);
  }

  req.body = value;
  return next();
}
