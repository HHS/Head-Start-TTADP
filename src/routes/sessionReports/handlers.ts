import { DECIMAL_BASE, REPORT_STATUSES, TRAINING_REPORT_STATUSES } from '@ttahub/common';
import stringify from 'csv-stringify/lib/sync';
import type { Request, Response } from 'express';
import httpCodes from 'http-codes';
import Joi from 'joi';
import handleErrors from '../../lib/apiErrorHandler';
import {
  trSessionChangesRequested,
  trSessionChangesRequestedToCollaborators,
  trSessionChangesRequestedToPocs,
  trSessionSubmittedForApproval,
} from '../../lib/mailer';
import EventReport from '../../policies/event';
import RecipientPolicy from '../../policies/recipient';
import { setTrainingReportReadRegions } from '../../services/accessValidation';
import { currentUserId } from '../../services/currentUser';
import { findEventBySmartsheetId } from '../../services/event';
import { REGIONAL_PD_WITH_NATIONAL_CENTERS } from '../../services/eventFlow';
import { groupsByRegion } from '../../services/groups';
import { recipientById } from '../../services/recipient';
import {
  createSession,
  destroySession,
  findSessionById,
  findSessionsByEventId,
  getPossibleSessionParticipants,
  getSessionReports,
  getSessionReportsByRecipient,
  updateSession,
} from '../../services/sessionReports';
import type {
  GetSessionReportsResponse,
  SessionReportTableRow,
} from '../../services/types/sessionReport';
import { userById } from '../../services/users';
import { getEventAuthorization } from '../events/handlers';
import { onTransactionCommitted } from '../transactionWrapper';

const namespace = 'SERVICE:SESSIONREPORTS';

const logContext = { namespace };

const facilitationSchema = Joi.string()
  .valid('national_center', 'regional_tta_staff', 'both')
  .required();

const FACILITATION_REQUIRED_MESSAGE =
  'Select who is providing the training: national_center, regional_tta_staff, or both';

/**
 * Sessions on Regional PD events with National Centers must say who is facilitating,
 * since facilitation selects the session's completion and approval workflow.
 * Applies to every path that creates a session.
 */
const isMissingRequiredFacilitation = (
  event: { data?: { eventOrganizer?: string } },
  data: { facilitation?: unknown } | undefined
): boolean =>
  event.data?.eventOrganizer === REGIONAL_PD_WITH_NATIONAL_CENTERS &&
  !!facilitationSchema.validate(data?.facilitation).error;

async function sendSessionReportCSV(rows: SessionReportTableRow[], res: Response) {
  const options = {
    header: true,
    quoted: true,
    quoted_empty: true,
    columns: [
      {
        key: 'eventId',
        header: 'Event ID',
      },
      {
        key: 'eventName',
        header: 'Event Title',
      },
      {
        key: 'goalTemplates',
        header: 'Supporting Goals',
      },
      {
        key: 'sessionName',
        header: 'Session Name',
      },
      {
        key: 'startDate',
        header: 'Session Start Date',
      },
      {
        key: 'endDate',
        header: 'Session End Date',
      },
      {
        key: 'objectiveTopics',
        header: 'Topics',
      },
      {
        key: 'recipients',
        header: 'Recipients',
      },
      {
        key: 'participants',
        header: 'Recipient Participants',
      },
      {
        key: 'duration',
        header: 'Duration (hours)',
      },
      {
        key: 'participantCount',
        header: 'Participant Count',
      },
      {
        key: 'deliveryMethod',
        header: 'Delivery type',
      },
      {
        key: 'trainers',
        header: 'Trainers',
      },
    ],
  };

  // Transform goalTemplates array to comma-separated string of standard values
  const transformedRows = rows.map((row) => ({
    ...row,
    objectiveTopics: Array.isArray(row.objectiveTopics) ? row.objectiveTopics.join(', ') : '',
    goalTemplates: Array.isArray(row.goalTemplates)
      ? row.goalTemplates.map((gt) => gt.standard).join(', ')
      : '',
    recipients: Array.isArray(row.recipients) ? row.recipients.map((r) => r.label).join(', ') : '',
    participants: Array.isArray(row.participants) ? row.participants.join(', ') : '',
    trainers: Array.isArray(row.trainers) ? row.trainers.map((t) => t.fullName).join('; ') : '',
  }));

  const csvData = stringify(transformedRows, options);

  res.attachment('training-reports.csv');
  return res.send(`\ufeff${csvData}`);
}

export const getHandler = async (req: Request, res: Response) => {
  try {
    let session;

    const { id, eventId } = req.params;

    let sessionEventId = eventId;
    const params = [id, eventId];

    if (params.every((param) => typeof param === 'undefined')) {
      return res.status(httpCodes.BAD_REQUEST).send({ message: 'Must provide a qualifier' });
    }

    if (id) {
      session = await findSessionById(Number(id));
      if (session?.event?.data?.status === 'Complete') {
        return res
          .status(httpCodes.FORBIDDEN)
          .send({ message: 'Sessions on completed training events cannot be edited.' });
      }

      sessionEventId = session.eventId;
    } else if (eventId) {
      sessionEventId = eventId;
    }

    // Event auth.
    const event = await findEventBySmartsheetId(sessionEventId);
    if (event.data && event.data.status === 'Complete') {
      return res
        .status(httpCodes.FORBIDDEN)
        .send({ message: 'Completed training events cannot be edited.' });
    }
    if (!event) {
      return res.status(httpCodes.NOT_FOUND).send({ message: 'Event not found' });
    }
    const eventAuth = await getEventAuthorization(req, res, event, session);
    if (!eventAuth.canEditSession()) {
      return res.sendStatus(403);
    }

    if (!session && eventId) {
      session = await findSessionsByEventId(event.id);
    }

    if (!session) {
      return res.status(httpCodes.NOT_FOUND).send({ message: 'Session Report not found' });
    }

    if (!sessionEventId) {
      sessionEventId = session.eventId;
    }

    if (sessionEventId === undefined) {
      return res.status(httpCodes.BAD_REQUEST).send({ message: 'Event ID is required' });
    }

    return res.status(httpCodes.OK).send(session);
  } catch (error) {
    return handleErrors(req, res, error, logContext);
  }
};

export const createHandler = async (req: Request, res: Response) => {
  try {
    if (!req.body) {
      return res.status(httpCodes.BAD_REQUEST).send({ message: 'Request body is empty' });
    }

    const { eventId, data } = req.body;

    if (eventId === undefined) {
      return res.status(httpCodes.BAD_REQUEST).send({ message: 'Event ID is required' });
    }

    // Get associated event to use for authorization for region write
    const event = await findEventBySmartsheetId(eventId);
    if (!event) {
      return res.status(httpCodes.NOT_FOUND).send({ message: 'Event not found' });
    }
    const auth = await getEventAuthorization(req, res, event);
    if (!auth.canCreateSession()) {
      return res.sendStatus(httpCodes.FORBIDDEN);
    }

    if (isMissingRequiredFacilitation(event, data)) {
      return res.status(httpCodes.BAD_REQUEST).send({ message: FACILITATION_REQUIRED_MESSAGE });
    }

    const session = await createSession({
      eventId: event.id,
      data: {
        ...data,
        eventName: event.data.eventName,
        eventDisplayId: event.eventId,
        regionId: event.regionId,
        eventOwner: event.ownerId,
      },
    });
    return res.status(httpCodes.CREATED).send(session);
  } catch (error) {
    return handleErrors(req, res, error, logContext);
  }
};

export const updateHandler = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    if (!req.body) {
      return res.status(httpCodes.BAD_REQUEST).send({ message: 'Request body is empty' });
    }

    if (id === undefined) {
      return res.status(httpCodes.BAD_REQUEST).send({ message: 'Session Report ID is required' });
    }

    // Both IDs below are event display (Smartsheet) IDs, e.g. "R01-PD-23-1037":
    // findSessionById exposes the saved event's display ID as `eventId`.
    const { eventId: requestEventDisplayId } = req.body;
    if (requestEventDisplayId === undefined) {
      return res.status(httpCodes.BAD_REQUEST).send({ message: 'Event ID is required' });
    }

    // Authorization is through the session's saved event, never the client-supplied one.
    const session = await findSessionById(Number(id));
    const sessionEventDisplayId = session ? String(session.eventId) : null;
    if (sessionEventDisplayId !== null && String(requestEventDisplayId) !== sessionEventDisplayId) {
      return res
        .status(httpCodes.FORBIDDEN)
        .send({ message: 'Event ID does not match the session report' });
    }

    const event = await findEventBySmartsheetId(
      sessionEventDisplayId ?? String(requestEventDisplayId)
    );
    if (!event) {
      return res.status(httpCodes.NOT_FOUND).send({ message: 'Event not found' });
    }
    const eventAuth = await getEventAuthorization(req, res, event, session);

    // With no existing session, updateSession creates one, so require create permission.
    const authorized = session ? eventAuth.canEditSession() : eventAuth.canCreateSession();
    if (!authorized) {
      return res.sendStatus(httpCodes.FORBIDDEN);
    }

    // Creating through this path must enforce the same rules as createHandler.
    if (!session && isMissingRequiredFacilitation(event, req.body.data)) {
      return res.status(httpCodes.BAD_REQUEST).send({ message: FACILITATION_REQUIRED_MESSAGE });
    }

    const updatedSession = await updateSession(
      Number(id),
      req.body,
      (work) => onTransactionCommitted(req, work),
      await currentUserId(req, res)
    );

    const previousStatus = (session?.data as { status?: string } | undefined)?.status;
    const updatedStatus = (updatedSession?.data as { status?: string } | undefined)?.status;

    // Only notify on the transition into "submitted" so later saves don't resend, or when a
    // session awaiting review is reassigned to a new approver (mirrors updateSession).
    const isReassigned =
      session?.submitted &&
      updatedSession?.submitted &&
      updatedSession.approverId !== session.approverId &&
      updatedStatus !== REPORT_STATUSES.NEEDS_ACTION &&
      updatedStatus !== TRAINING_REPORT_STATUSES.COMPLETE;
    if ((!session?.submitted && updatedSession?.submitted) || isReassigned) {
      onTransactionCommitted(req, () => trSessionSubmittedForApproval(event, updatedSession));
    }

    // Likewise, only email the owner (TR-4b), collaborators (TR-4d) and POCs (TR-4f) on the
    // transition into "needs action".
    if (
      previousStatus !== REPORT_STATUSES.NEEDS_ACTION &&
      updatedStatus === REPORT_STATUSES.NEEDS_ACTION
    ) {
      onTransactionCommitted(req, async () => {
        await Promise.all([
          trSessionChangesRequested(event, updatedSession),
          trSessionChangesRequestedToCollaborators(event, updatedSession),
          trSessionChangesRequestedToPocs(event, updatedSession),
        ]);
      });
    }

    return res.status(httpCodes.CREATED).send(updatedSession);
  } catch (error) {
    return handleErrors(req, res, error, logContext);
  }
};

export const deleteHandler = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    if (id === undefined) {
      return res.status(httpCodes.BAD_REQUEST).send({ message: 'Session Report ID is required' });
    }

    const session = await findSessionById(Number(id));
    if (!session) {
      return res.status(httpCodes.NOT_FOUND).send({ message: 'Session not found' });
    }

    // Authorization is through the associated event
    // so we need to get the event first
    const event = await findEventBySmartsheetId(String(session.eventId));
    const eventAuth = await getEventAuthorization(req, res, event);
    if (!eventAuth.canDeleteSession()) {
      return res.sendStatus(403);
    }

    // Delete the session
    await destroySession(Number(id));
    return res.status(httpCodes.OK).send({ message: 'Session report deleted' });
  } catch (error) {
    return handleErrors(req, res, error, logContext);
  }
};

export const getParticipants = async (req: Request, res: Response) => {
  try {
    const { sessionReportId } = req.params; // checked by middleware
    const sessionId = Number(sessionReportId);
    const session = await findSessionById(sessionId);
    if (!session) {
      return res.status(httpCodes.NOT_FOUND).send({ message: 'Session not found' });
    }

    const event = await findEventBySmartsheetId(String(session.eventId));

    if (!event) {
      return res.status(httpCodes.NOT_FOUND).send({ message: 'Event not found' });
    }

    const eventAuth = await getEventAuthorization(req, res, event, session);
    if (!eventAuth.canEditSession()) {
      return res.sendStatus(403);
    }

    const participants = await getPossibleSessionParticipants(sessionId);
    return res.status(httpCodes.OK).send(participants);
  } catch (error) {
    console.log(error);
    return handleErrors(req, res, error, logContext);
  }
};

export async function getGroups(req: Request, res: Response): Promise<void> {
  const { region } = req.query as { region: string };
  const userId = await currentUserId(req, res);
  const user = await userById(userId);
  const regionNumber = parseInt(region, DECIMAL_BASE);
  const eventPolicy = new EventReport(user, { regionId: regionNumber });
  // Has correct TR permissions.
  if (!eventPolicy.canGetGroupsForEditingSession()) {
    res.sendStatus(403);
    return;
  }
  try {
    // Get groups for shared users and region.
    const groups = await groupsByRegion(regionNumber, userId);
    res.json(groups);
  } catch (error) {
    await handleErrors(req, res, error, logContext);
  }
}

export const getSessionReportsHandler = async (req: Request, res: Response) => {
  try {
    const userId = await currentUserId(req, res);

    // Extract query parameters
    const { sortBy, sortDir, offset, limit, format, ...filterParams } = req.query as Record<
      string,
      string | string[] | undefined
    >;

    const normalizedFilterParams = { ...filterParams };

    if (typeof normalizedFilterParams['region.in'] === 'string') {
      normalizedFilterParams['region.in'] = [normalizedFilterParams['region.in']];
    }

    if (typeof normalizedFilterParams['region.in[]'] === 'string') {
      normalizedFilterParams['region.in[]'] = [normalizedFilterParams['region.in[]']];
    }

    const recipientId = [req.query.recipientId].flat()[0];

    if (recipientId) {
      // Cross-region by design (all of the recipient's sessions regardless of TR region),
      // but the caller must still be authorized to view this recipient's record.
      const recipient = await recipientById(recipientId, {});
      if (!recipient) {
        return res.status(httpCodes.NOT_FOUND).send({ message: 'Recipient not found' });
      }
      const user = await userById(userId);
      const recipientAuth = new RecipientPolicy(user, recipient);
      if (!recipientAuth.canViewTrainingReports()) {
        return res.sendStatus(httpCodes.FORBIDDEN);
      }
    }

    // Previously, we returned a FORBIDDEN (403) error after checking to see if
    // a user had regions, however, missing region URL params would cause
    // overly permissive access to session reports.
    // Using setTrainingReportReadRegions switches to the pattern used throughout the rest
    // of our application/handlers (the user experience will be the same: an empty sessions table)
    const filteredFilterParams = recipientId
      ? normalizedFilterParams
      : await setTrainingReportReadRegions(normalizedFilterParams, userId);

    // Build params object for service
    // Region filtering has already been applied via setTrainingReportReadRegions
    // For CSV export, don't apply limit/offset to get all rows

    let offsetValue = offset ? Number(offset) : 0;
    let limitValue: number | 'all' = limit ? Number(limit) : 10;

    const formatValue = format ? [format].flat()[0].toLowerCase() : 'json';
    const isCSV = format === 'csv';

    if (isCSV) {
      offsetValue = 0;
      limitValue = 'all';
    }

    const serviceParams = {
      sortBy: sortBy || 'id',
      sortDir: sortDir || 'DESC',
      offset: offsetValue,
      limit: limitValue,
      format: formatValue as 'json' | 'csv',
      ...filteredFilterParams,
      userId,
    };

    const result: GetSessionReportsResponse = recipientId
      ? await getSessionReportsByRecipient({ ...serviceParams, recipientId })
      : await getSessionReports(serviceParams);

    // Handle CSV response
    if (format === 'csv') {
      return await sendSessionReportCSV(result.rows, res);
    }

    // Return JSON response
    return res.json(result);
  } catch (error) {
    return handleErrors(req, res, error, logContext);
  }
};
