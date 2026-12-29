import express from 'express';
import {
  checkRecipientIdParam,
  checkRegionIdParam,
  checkTtaRequestIdParam,
} from '../../middleware/checkIdParamMiddleware';
import { nameTransactionByBase } from '../../middleware/newRelicMiddleware';
import transactionWrapper from '../transactionWrapper';
import {
  approveTtaRequest,
  batchApproveTtaRequests,
  createTtaRequest,
  getResolvedTtaRequests,
  getResolvedTtaRequestsByRecipient,
  getTtaRequest,
  getTtaRequestApprovers,
  getTtaRequestAssignableStaff,
  getTtaRequestReviewers,
  getTtaRequests,
  getTtaRequestsByRecipient,
  reviewTtaRequest,
  saveTtaRequest,
  submitTtaRequest,
} from './handlers';
import {
  checkApproveTtaRequestBody,
  checkBatchApproveTtaRequestsBody,
  checkCreateTtaRequestBody,
  checkReviewTtaRequestBody,
  checkSubmitTtaRequestBody,
  checkTtaRequestListQuery,
  checkUpdateTtaRequestBody,
} from './middleware';

const router = express.Router();

/**
 * API for TTA requests
 * Comment above each route matches the frontend method call
 */

// getTtaRequests
router.get('/', checkTtaRequestListQuery, transactionWrapper(getTtaRequests));

// getResolvedTtaRequests; before the request routes, which would take it for a request id
router.get('/resolved', checkTtaRequestListQuery, transactionWrapper(getResolvedTtaRequests));

// getResolvedTtaRequestsByRecipient
router.get(
  '/region/:regionId/recipient/:recipientId/resolved',
  checkRegionIdParam,
  checkRecipientIdParam,
  transactionWrapper(getResolvedTtaRequestsByRecipient)
);

// getTtaRequestsByRecipient
router.get(
  '/region/:regionId/recipient/:recipientId',
  checkRegionIdParam,
  checkRecipientIdParam,
  transactionWrapper(getTtaRequestsByRecipient)
);

// getTtaRequestReviewers
router.get(
  '/region/:regionId/reviewers',
  checkRegionIdParam,
  transactionWrapper(getTtaRequestReviewers)
);

// getTtaRequestAssignableStaff
router.get(
  '/region/:regionId/assignable-staff',
  checkRegionIdParam,
  transactionWrapper(getTtaRequestAssignableStaff)
);

// getTtaRequestApprovers
router.get(
  '/region/:regionId/approvers',
  checkRegionIdParam,
  transactionWrapper(getTtaRequestApprovers)
);

// createTtaRequest
router.post('/', checkCreateTtaRequestBody, transactionWrapper(createTtaRequest));

// getTtaRequest
router.get(
  '/:ttaRequestId',
  nameTransactionByBase,
  checkTtaRequestIdParam,
  transactionWrapper(getTtaRequest)
);

// submitTtaRequest
router.put(
  '/:ttaRequestId/submit',
  checkTtaRequestIdParam,
  checkSubmitTtaRequestBody,
  transactionWrapper(submitTtaRequest)
);

// reviewTtaRequest
router.put(
  '/:ttaRequestId/review',
  checkTtaRequestIdParam,
  checkReviewTtaRequestBody,
  transactionWrapper(reviewTtaRequest)
);

// approveTtaRequest
router.put(
  '/:ttaRequestId/approve',
  checkTtaRequestIdParam,
  checkApproveTtaRequestBody,
  transactionWrapper(approveTtaRequest)
);

// batchApproveTtaRequests; before saveTtaRequest, which would take "approve" for a request id
router.put(
  '/approve',
  checkBatchApproveTtaRequestsBody,
  transactionWrapper(batchApproveTtaRequests)
);

// saveTtaRequest
router.put(
  '/:ttaRequestId',
  checkTtaRequestIdParam,
  checkUpdateTtaRequestBody,
  transactionWrapper(saveTtaRequest)
);

export default router;
