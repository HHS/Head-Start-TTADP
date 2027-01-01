import { APPROVER_STATUSES } from '@ttahub/common';
import type { Request, Response } from 'express';
import httpCodes from 'http-codes';
import handleErrors from '../../lib/apiErrorHandler';
import { respondWithServiceError } from '../../lib/serviceError';
import TtaRequestPolicy from '../../policies/ttaRequest';
import filtersToScopes from '../../scopes';
import { setTtaRequestReadRegions } from '../../services/accessValidation';
import { currentUserId } from '../../services/currentUser';
import {
  approveTtaRequest as approveTtaRequestService,
  createTtaRequest as createTtaRequestService,
  deleteTtaRequest as deleteTtaRequestService,
  getTtaRequests as getTtaRequestsService,
  lockTtaRequest,
  lockTtaRequestGrants,
  reviewTtaRequest as reviewTtaRequestService,
  submitTtaRequest as submitTtaRequestService,
  type TtaRequestList,
  ttaRequestApprovingCors,
  ttaRequestAssignableStaff,
  ttaRequestById,
  ttaRequestReviewers,
  updateTtaRequest,
} from '../../services/ttaRequests';
import { userById } from '../../services/users';
import { respondOnceCommitted } from '../transactionWrapper';

const namespace = 'SERVICE:TTA_REQUESTS';

const logContext = {
  namespace,
};

/** the regions' requests the user can read, as the list's table shows them */
async function listTtaRequests(req: Request, res: Response, list: TtaRequestList) {
  try {
    const userId = await currentUserId(req, res);
    // filter the query so that only regions the user has permission to are included
    const query = await setTtaRequestReadRegions(req.query, userId);
    const { ttaRequest: scopes } = await filtersToScopes(query, { userId });

    const ttaRequests = await getTtaRequestsService(scopes, userId, null, list);
    res.json(ttaRequests);
  } catch (error) {
    await handleErrors(req, res, error, logContext);
  }
}

/** one recipient's requests in a region, as the recipient record's table shows them */
async function listTtaRequestsByRecipient(req: Request, res: Response, list: TtaRequestList) {
  try {
    const { regionId, recipientId } = req.params;
    const userId = await currentUserId(req, res);
    const user = await userById(userId);
    const authorization = new TtaRequestPolicy(user, Number(regionId));

    if (!authorization.canGet()) {
      res.sendStatus(httpCodes.FORBIDDEN);
      return;
    }

    const { ttaRequest: scopes } = await filtersToScopes({ 'region.in': [regionId] }, { userId });

    const ttaRequests = await getTtaRequestsService(scopes, userId, Number(recipientId), list);
    res.json(ttaRequests);
  } catch (error) {
    await handleErrors(req, res, error, logContext);
  }
}

export const getTtaRequests = (req: Request, res: Response) => listTtaRequests(req, res, 'active');

export const getApprovedTtaRequests = (req: Request, res: Response) =>
  listTtaRequests(req, res, 'approved');

export const getTtaRequestsByRecipient = (req: Request, res: Response) =>
  listTtaRequestsByRecipient(req, res, 'active');

export const getApprovedTtaRequestsByRecipient = (req: Request, res: Response) =>
  listTtaRequestsByRecipient(req, res, 'approved');

export async function getTtaRequestReviewers(req: Request, res: Response) {
  try {
    const { regionId } = req.params;
    const userId = await currentUserId(req, res);
    const user = await userById(userId);
    const authorization = new TtaRequestPolicy(user, Number(regionId));

    if (!authorization.canGet()) {
      res.sendStatus(httpCodes.FORBIDDEN);
      return;
    }

    const reviewers = await ttaRequestReviewers(Number(regionId));
    res.json(reviewers);
  } catch (error) {
    await handleErrors(req, res, error, logContext);
  }
}

export async function getTtaRequestAssignableStaff(req: Request, res: Response) {
  try {
    const { regionId } = req.params;
    const userId = await currentUserId(req, res);
    const user = await userById(userId);
    const authorization = new TtaRequestPolicy(user, Number(regionId));

    if (!authorization.canGet()) {
      res.sendStatus(httpCodes.FORBIDDEN);
      return;
    }

    const staff = await ttaRequestAssignableStaff(Number(regionId));
    res.json(staff);
  } catch (error) {
    await handleErrors(req, res, error, logContext);
  }
}

export async function getTtaRequestApprovers(req: Request, res: Response) {
  try {
    const { regionId } = req.params;
    const userId = await currentUserId(req, res);
    const user = await userById(userId);
    const authorization = new TtaRequestPolicy(user, Number(regionId));

    if (!authorization.canGet()) {
      res.sendStatus(httpCodes.FORBIDDEN);
      return;
    }

    const approvers = await ttaRequestApprovingCors(Number(regionId));
    res.json(approvers);
  } catch (error) {
    await handleErrors(req, res, error, logContext);
  }
}

export async function getTtaRequest(req: Request, res: Response) {
  try {
    const { ttaRequestId } = req.params;
    const ttaRequest = await ttaRequestById(Number(ttaRequestId));

    if (!ttaRequest) {
      res.sendStatus(httpCodes.NOT_FOUND);
      return;
    }

    const userId = await currentUserId(req, res);
    const user = await userById(userId);
    const authorization = new TtaRequestPolicy(user, ttaRequest.regionId, ttaRequest);

    if (!authorization.canGet()) {
      res.sendStatus(httpCodes.FORBIDDEN);
      return;
    }

    // toJSON keeps the virtual fields
    res.json(ttaRequest.toJSON());
  } catch (error) {
    await handleErrors(req, res, error, logContext);
  }
}

export async function createTtaRequest(req: Request, res: Response) {
  try {
    const data = req.body;
    const userId = await currentUserId(req, res);
    const user = await userById(userId);
    const authorization = new TtaRequestPolicy(user, data.regionId);

    if (!authorization.canCreate()) {
      res.sendStatus(httpCodes.FORBIDDEN);
      return;
    }

    const ttaRequest = await createTtaRequestService(data, userId);
    respondOnceCommitted(req, () => res.status(httpCodes.CREATED).json(ttaRequest));
  } catch (error) {
    if (respondWithServiceError(res, error)) {
      return;
    }
    await handleErrors(req, res, error, logContext);
  }
}

export async function saveTtaRequest(req: Request, res: Response) {
  try {
    const { ttaRequestId } = req.params;
    await lockTtaRequest(Number(ttaRequestId));
    const existing = await ttaRequestById(Number(ttaRequestId));

    if (!existing) {
      res.sendStatus(httpCodes.NOT_FOUND);
      return;
    }

    const userId = await currentUserId(req, res);
    const user = await userById(userId);
    const authorization = new TtaRequestPolicy(user, existing.regionId, existing);

    if (!authorization.canUpdate()) {
      res.sendStatus(httpCodes.FORBIDDEN);
      return;
    }

    // the reviewer edits the request's details, its grants among them, but not who it is for,
    // who reviews it or the creator's notes
    const {
      recipientId: _recipientId,
      reviewerId: _reviewerId,
      creatorNotes: _creatorNotes,
      ...details
    } = req.body;
    const data = authorization.canReviewerEdit() ? details : req.body;

    const ttaRequest = await updateTtaRequest(existing, data, userId);
    respondOnceCommitted(req, () => res.json(ttaRequest));
  } catch (error) {
    if (respondWithServiceError(res, error)) {
      return;
    }
    await handleErrors(req, res, error, logContext);
  }
}

export async function submitTtaRequest(req: Request, res: Response) {
  try {
    const { ttaRequestId } = req.params;
    await lockTtaRequest(Number(ttaRequestId));
    const existing = await ttaRequestById(Number(ttaRequestId));

    if (!existing) {
      res.sendStatus(httpCodes.NOT_FOUND);
      return;
    }

    const userId = await currentUserId(req, res);
    const user = await userById(userId);
    const authorization = new TtaRequestPolicy(user, existing.regionId, existing);

    // only the creator's draft, or a request sent back to them, can be submitted
    if (!authorization.canSubmit()) {
      res.sendStatus(httpCodes.FORBIDDEN);
      return;
    }

    const ttaRequest = await submitTtaRequestService(existing, req.body, userId);
    respondOnceCommitted(req, () => res.json(ttaRequest));
  } catch (error) {
    // Errors that set their own statusCode are deliberate client responses
    if (error?.statusCode) {
      const responseBody = error.responseBody ?? { error: error.message };
      // the draft was saved before the check failed, so the wrapper must roll it back
      // before it sends the response
      if ((req as Request & { inTransactionWrapper?: boolean }).inTransactionWrapper) {
        throw Object.assign(error, { responseBody });
      }
      res.status(error.statusCode).json(responseBody);
      return;
    }
    await handleErrors(req, res, error, logContext);
  }
}

export async function reviewTtaRequest(req: Request, res: Response) {
  try {
    const { ttaRequestId } = req.params;
    await lockTtaRequest(Number(ttaRequestId));
    const existing = await ttaRequestById(Number(ttaRequestId));

    if (!existing) {
      res.sendStatus(httpCodes.NOT_FOUND);
      return;
    }

    const userId = await currentUserId(req, res);
    const user = await userById(userId);
    const authorization = new TtaRequestPolicy(user, existing.regionId, existing);

    if (!authorization.canReview()) {
      res.sendStatus(httpCodes.FORBIDDEN);
      return;
    }

    const ttaRequest = await reviewTtaRequestService(existing, req.body, userId);
    respondOnceCommitted(req, () => res.json(ttaRequest));
  } catch (error) {
    // the service rejects a review before it writes anything, so there is nothing for the
    // wrapper to roll back, unlike a submission
    if (respondWithServiceError(res, error)) {
      return;
    }
    await handleErrors(req, res, error, logContext);
  }
}

export async function approveTtaRequest(req: Request, res: Response) {
  try {
    const { ttaRequestId } = req.params;
    await lockTtaRequest(Number(ttaRequestId));
    const existing = await ttaRequestById(Number(ttaRequestId));

    if (!existing) {
      res.sendStatus(httpCodes.NOT_FOUND);
      return;
    }

    const userId = await currentUserId(req, res);
    const user = await userById(userId);
    const authorization = new TtaRequestPolicy(user, existing.regionId, existing);

    if (!authorization.canApprove()) {
      res.sendStatus(httpCodes.FORBIDDEN);
      return;
    }

    const ttaRequest = await approveTtaRequestService(existing, req.body, userId);
    respondOnceCommitted(req, () => res.json(ttaRequest));
  } catch (error) {
    // Errors that set their own statusCode are deliberate client responses
    if (error?.statusCode) {
      const responseBody = error.responseBody ?? { error: error.message };
      // goals may have been created or reopened before the error, so the wrapper must roll
      // them back before it sends the response
      if ((req as Request & { inTransactionWrapper?: boolean }).inTransactionWrapper) {
        throw Object.assign(error, { responseBody });
      }
      res.status(error.statusCode).json(responseBody);
      return;
    }
    await handleErrors(req, res, error, logContext);
  }
}

/**
 * The COR approves every request they selected, or none of them: each must be awaiting their
 * approval, and any one that isn't, or that can't be approved, rejects the whole batch
 */
export async function batchApproveTtaRequests(req: Request, res: Response) {
  try {
    // locked in a consistent order so two overlapping batches can't deadlock
    const ids = [...(req.body.ids as number[])].sort((a, b) => a - b);
    for (const id of ids) {
      // the locks are taken one at a time, in order
      await lockTtaRequest(id);
    }

    const existing = await Promise.all(ids.map((id) => ttaRequestById(id)));

    if (existing.some((ttaRequest) => !ttaRequest)) {
      res.sendStatus(httpCodes.NOT_FOUND);
      return;
    }

    const userId = await currentUserId(req, res);
    const user = await userById(userId);
    const allApprovable = existing.every((ttaRequest) =>
      new TtaRequestPolicy(user, ttaRequest.regionId, ttaRequest).canApprove()
    );

    if (!allApprovable) {
      res.sendStatus(httpCodes.FORBIDDEN);
      return;
    }

    // each approval locks its grants until the batch commits, so all of them are locked first,
    // in one order, or two batches sharing grants could each hold one the other needs
    await lockTtaRequestGrants(ids);

    const approved = [];
    for (const ttaRequest of existing) {
      // each approval creates goals, so they run in turn
      approved.push(
        await approveTtaRequestService(ttaRequest, { status: APPROVER_STATUSES.APPROVED }, userId)
      );
    }

    respondOnceCommitted(req, () => res.json(approved));
  } catch (error) {
    // as when approving one request, an error that sets its own statusCode is a deliberate
    // client response, and the wrapper must roll back the goals already created first
    if (error?.statusCode) {
      const responseBody = error.responseBody ?? { error: error.message };
      if ((req as Request & { inTransactionWrapper?: boolean }).inTransactionWrapper) {
        throw Object.assign(error, { responseBody });
      }
      res.status(error.statusCode).json(responseBody);
      return;
    }
    await handleErrors(req, res, error, logContext);
  }
}

export async function deleteTtaRequest(req: Request, res: Response) {
  try {
    const { ttaRequestId } = req.params;
    // so a delete that overlaps the COR's approval sees the request approved
    await lockTtaRequest(Number(ttaRequestId));
    const existing = await ttaRequestById(Number(ttaRequestId));

    if (!existing) {
      res.sendStatus(httpCodes.NOT_FOUND);
      return;
    }

    const userId = await currentUserId(req, res);
    const user = await userById(userId);
    const authorization = new TtaRequestPolicy(user, existing.regionId, existing);

    if (!authorization.canDelete()) {
      res.sendStatus(httpCodes.FORBIDDEN);
      return;
    }

    await deleteTtaRequestService(existing.id);
    respondOnceCommitted(req, () => res.sendStatus(httpCodes.NO_CONTENT));
  } catch (error) {
    await handleErrors(req, res, error, logContext);
  }
}
