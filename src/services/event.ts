/* eslint-disable max-len */

import {
  ALL_STATES_FLATTENED,
  EVENT_AUDIENCE,
  EVENT_TARGET_POPULATIONS,
  REASONS,
  REPORT_STATUSES,
  TARGET_POPULATIONS,
  TRAINING_REPORT_STATUSES as TRS,
} from '@ttahub/common';
import { parse } from 'csv-parse/sync';
import moment from 'moment';
import { cast, Op, type WhereOptions as SequelizeWhereOptions, Transaction } from 'sequelize';
import { FILE_STATUSES } from '../constants';
import { trCollaboratorAdded, trEventComplete, trOwnerAdded, trPocAdded } from '../lib/mailer';
import runInSavepoint from '../lib/runInSavepoint';
import { parseStoredDate } from '../lib/utils';
import { auditLogger } from '../logger';
import db from '../models';
import EventReport from '../policies/event';
import { getAddedUserIds, getNewPocIds } from './eventFlow';
import {
  archiveEventDetailsNotifications,
  archiveSessionDetailsNotifications,
  archiveSessionNeedsActionNotifications,
  archiveSessionSubmittedNotifications,
  createEventImportedNotification,
  createNotificationForNewCollaborators,
  createNotificationForNewPocs,
} from './notifications/trainingReport';
import type {
  CreateEventRequest,
  EventShape,
  SessionShape,
  TRAlertShape,
  UpdateEventRequest,
} from './types/event';

const {
  EventReportPilot,
  SessionReportPilot,
  GoalTemplate,
  User,
  EventReportPilotNationalCenterUser,
  File,
  sequelize,
} = db;

type WhereOptions = {
  id?: number;
  ownerId?: number;
  pocIds?: number[];
  collaboratorIds?: number[];
  regionId?: number;
};

const EVENT_REPORT_PILOT_VERSION = 2;

export const validateFields = (request, requiredFields) => {
  const missingFields = requiredFields.filter((field) => !request[field]);

  if (missingFields.length) {
    throw new Error(`Missing required fields: ${missingFields.join(', ')}`);
  }
};

const INCLUDED_SESSION_ATTRIBUTES = [
  'id',
  'eventId',
  'data',
  'createdAt',
  'updatedAt',
  'approverId',
  'submitted',
  'submitterId',
  // startDate/endDate are dedicated columns and the single source of truth for
  // session dates; the JSONB data.startDate/data.endDate are re-derived from them
  // on read (see injectSessionColumnDates).
  'startDate',
  'endDate',
];

/**
 * Re-derives the display `data.startDate` / `data.endDate` (MM/DD/YYYY) from the
 * dedicated startDate/endDate columns, which are the single source of truth.
 * Mirrors services/sessionReports.ts#findSessionHelper so the JSONB values the
 * frontend and alert logic read stay in sync with the columns. Mutates and
 * returns the given session model instance.
 */
const injectSessionColumnDates = (session) => {
  if (!session) return session;
  const rawStart = session.get('startDate') as string | null;
  const rawEnd = session.get('endDate') as string | null;
  session.set(
    'data',
    {
      ...((session.get('data') as Record<string, unknown>) ?? {}),
      startDate: rawStart ? moment(rawStart, 'YYYY-MM-DD').format('MM/DD/YYYY') : '',
      endDate: rawEnd ? moment(rawEnd, 'YYYY-MM-DD').format('MM/DD/YYYY') : '',
    },
    { raw: true }
  );
  return session;
};

/**
 * Creates an event.
 *
 * @param {CreateEventRequest} request - The request data for creating the event.
 * @param {string} request.ownerId - The ID of the owner.
 * @param {number[]} request.pocIds - The IDs of the points of contact.
 * @param {string[]} request.collaboratorIds - An array of IDs of collaborators.
 * @param {string} request.regionId - The ID of the region where the event will take place.
 * @param {unknown} request.data - The data associated with the event.
 *
 * @returns {Promise<EventShape>} A promise that resolves to the created event.
 *
 * @throws {Error} If any required fields are missing in the request data.
 */
/**
 * Defers best-effort side effects (emails) until the request's transaction commits, so their
 * queries can't abort it and nothing is queued for a change that doesn't persist. Route handlers
 * pass onTransactionCommitted; the default runs the work immediately.
 */
type RunAfterCommit = (work: () => Promise<void>) => void | Promise<void>;

const runNow: RunAfterCommit = (work) => work();

/**
 * Notifies the users newly added as Regional points of contact: in-app (TR-1a) and by email
 * (TR-1b). A notification failure must never fail the save.
 */
async function notifyNewPocs(
  event: { id: number; eventId: string; ownerId: number; data: { eventOrganizer?: string } },
  previousPocIds: number[] | null | undefined,
  currentPocIds: number[] | null | undefined,
  runAfterCommit: RunAfterCommit
): Promise<void> {
  await runInSavepoint(
    () => createNotificationForNewPocs(event, previousPocIds, currentPocIds),
    `Error creating POC added notifications for event ${event.id}:`
  );
  // TR-1b: the mailer catches its own errors, but a failed query would still abort the request
  // transaction (CLS) without rolling back the savepoint, so send only after the commit
  const newPocIds = getNewPocIds(event, previousPocIds, currentPocIds);
  await runAfterCommit(() => trPocAdded(event, newPocIds));
}

/**
 * Notifies the users newly added as Event Collaborators: in-app (TR-2a) and by email (TR-2b).
 * A notification failure must never fail the save.
 */
async function notifyNewCollaborators(
  event: { id: number; eventId: string; ownerId: number },
  previousCollaboratorIds: number[] | null | undefined,
  currentCollaboratorIds: number[] | null | undefined,
  runAfterCommit: RunAfterCommit
): Promise<void> {
  await runInSavepoint(
    () =>
      createNotificationForNewCollaborators(event, previousCollaboratorIds, currentCollaboratorIds),
    `Error creating collaborator added notifications for event ${event.id}:`
  );
  // TR-2b: sent after the commit for the same reason as TR-1b
  const newCollaboratorIds = getAddedUserIds(
    event.ownerId,
    previousCollaboratorIds,
    currentCollaboratorIds
  );
  if (newCollaboratorIds.length) {
    await runAfterCommit(async () => {
      await Promise.all(newCollaboratorIds.map((id) => trCollaboratorAdded(event, id)));
    });
  }
}

/**
 * Notifies the Event Creator that a new Training Report was imported into the TTA Hub: in-app
 * (TR-28a) and by email (TR-28b). A notification failure must never fail the import.
 */
async function notifyEventImported(
  event: { id: number; eventId: string; ownerId: number },
  runAfterCommit: RunAfterCommit
): Promise<void> {
  await runInSavepoint(
    () => createEventImportedNotification(event),
    `Error creating event imported notification for event ${event.id}:`
  );
  // TR-28b: sent after the commit for the same reason as TR-1b
  await runAfterCommit(() => trOwnerAdded(event, event.ownerId));
}

export async function createEvent(
  request: CreateEventRequest,
  runAfterCommit: RunAfterCommit = runNow
): Promise<EventShape> {
  validateFields(request, ['ownerId', 'regionId', 'data']);

  const { ownerId, pocIds, collaboratorIds, regionId, data } = request;

  // The event display id is provided via `data.eventId` but is stored solely in
  // the dedicated `eventId` column (the single source of truth); it is not
  // persisted back into the JSONB `data`. `checkCreateEventBody` requires it on the API
  // route; the column's NOT NULL constraint rejects it being missing for other callers.
  const { eventId, ...dataWithoutEventId } = data;

  const created = await EventReportPilot.create({
    ownerId,
    pocIds,
    collaboratorIds,
    regionId,
    eventId,
    data: cast(JSON.stringify(dataWithoutEventId), 'jsonb'),
  });

  await notifyEventImported(created, runAfterCommit);
  await notifyNewCollaborators(created, [], collaboratorIds, runAfterCommit);
  await notifyNewPocs(created, [], pocIds, runAfterCommit);

  return created;
}

/**
 * Deletes all training reports and an event report based on the provided event id.
 * @param id - The id of the event to be deleted
 * @returns - A promise that resolves when both records have been successfully deleted
 * @throws - Throws an error if either of the delete operations fail
 */
export async function destroyEvent(id: number): Promise<void> {
  await runInSavepoint(async () => {
    const sessions = await SessionReportPilot.findAll({
      where: { eventId: id },
      attributes: ['id'],
    });
    await Promise.all([
      archiveEventDetailsNotifications(id, { removeLink: true }),
      ...sessions.flatMap((session) => [
        archiveSessionNeedsActionNotifications(session.id, { removeLink: true }),
        archiveSessionSubmittedNotifications(session.id, { removeLink: true }),
        archiveSessionDetailsNotifications(session.id, { removeLink: true }),
      ]),
    ]);
  }, `Error archiving notifications for event ${id}:`);
  try {
    auditLogger.info(`Deleting session reports for event ${id}`);
    await SessionReportPilot.destroy({ where: { eventId: id } });
  } catch (e) {
    auditLogger.error(`Error deleting session reports for event ${id}:`, e);
  }
  try {
    auditLogger.info(`Deleting event report for event ${id}`);
    await EventReportPilot.destroy({ where: { id } });
  } catch (e) {
    auditLogger.error(`Error deleting event report for event ${id}:`, e);
  }
}

export async function findEventHelper(
  where,
  plural = false,
  { includeSessions = true }: { includeSessions?: boolean } = {}
): Promise<EventShape | EventShape[] | null> {
  const query = {
    attributes: [
      'id',
      'ownerId',
      'pocIds',
      'collaboratorIds',
      'regionId',
      'eventId',
      'data',
      'updatedAt',
      'version',
    ],
    where,
    include: [
      {
        model: EventReportPilotNationalCenterUser,
        as: 'eventReportPilotNationalCenterUsers',
      },
      ...(includeSessions
        ? [
            {
              model: SessionReportPilot,
              include: [
                {
                  required: false,
                  model: File,
                  as: 'supportingAttachments',
                  where: {
                    status: {
                      [Op.ne]: FILE_STATUSES.UPLOAD_FAILED,
                    },
                  },
                },
                {
                  model: GoalTemplate,
                  as: 'goalTemplates',
                  attributes: ['id', 'standard'],
                  through: { attributes: [] }, // exclude join table attributes
                },
                {
                  required: false,
                  model: User,
                  as: 'trainers',
                  attributes: ['fullName', 'name', 'id'],
                  include: [
                    {
                      model: db.Role,
                      as: 'roles',
                      attributes: ['name'],
                    },
                  ],
                },
              ],
              attributes: INCLUDED_SESSION_ATTRIBUTES,
              as: 'sessionReports',
              separate: true, // This is required to order the joined table results.
              order: [
                ['startDate', 'ASC'],
                ['data.sessionName', 'ASC'],
                ['createdAt', 'ASC'],
              ],
            },
          ]
        : []),
    ],
  };

  const event = plural
    ? await EventReportPilot.findAll(query)
    : await EventReportPilot.findOne(query);

  if (!event) {
    return null;
  }

  if (Array.isArray(event)) {
    event.forEach((e) => {
      (e.sessionReports ?? []).forEach(injectSessionColumnDates);
    });
    return event;
  }

  let { owner } = event.data;

  if (!owner) {
    if (event.ownerId) {
      const ownerUser = await User.findOne({
        where: { id: event.ownerId },
        attributes: ['name', 'email', 'id', 'fullName'],
        include: [
          {
            model: db.Role,
            as: 'roles',
          },
        ],
      });

      if (ownerUser) {
        owner = ownerUser.toJSON();
      }
    }
  }

  return {
    id: event?.id,
    ownerId: event?.ownerId,
    owner,
    pocIds: event?.pocIds,
    collaboratorIds: event?.collaboratorIds,
    regionId: event?.regionId,
    eventId: event?.eventId,
    data: event?.data,
    updatedAt: event?.updatedAt,
    sessionReports: (event?.sessionReports ?? []).map(injectSessionColumnDates),
    version: event?.version ?? EVENT_REPORT_PILOT_VERSION,
  };
}

interface FindEventHelperBlobOptions {
  key: string;
  value: string;
  regions: number[] | undefined;
  fallbackValue?: string;
  allowNull?: boolean;
  scopes: SequelizeWhereOptions[];
  limit?: number;
  offset?: number;
}

type EventHelperBlobWhereOptions = Pick<
  FindEventHelperBlobOptions,
  'key' | 'value' | 'regions' | 'allowNull' | 'scopes'
>;

function eventHelperBlobWhere({
  key,
  value,
  regions,
  allowNull = false,
  scopes,
}: EventHelperBlobWhereOptions): object {
  const getClause = () => {
    if (allowNull) {
      return {
        [Op.or]: [{ [key]: value }, { [key]: { [Op.eq]: null } }],
      };
    }

    return { [key]: value };
  };

  let where: object = { data: { ...getClause() } };
  if (scopes) {
    where = {
      [Op.and]: scopes,
      ...where,
    };
  } else if (regions && regions.length) {
    // @ts-expect-error
    where.regionId = regions;
  }

  return where;
}

export async function countEventHelperBlob(options: EventHelperBlobWhereOptions): Promise<number> {
  return EventReportPilot.count({ where: eventHelperBlobWhere(options) });
}

export async function findEventHelperBlob({
  key,
  value,
  regions,
  fallbackValue,
  allowNull = false,
  scopes,
  limit,
  offset,
}: FindEventHelperBlobOptions): Promise<EventShape[]> {
  const where = eventHelperBlobWhere({ key, value, regions, allowNull, scopes });

  const events = await EventReportPilot.findAll({
    attributes: ['id', 'eventId', 'ownerId', 'pocIds', 'collaboratorIds', 'regionId', 'data'],
    include: [
      {
        model: SessionReportPilot,
        as: 'sessionReports',
        separate: true, // This is required to order the joined table results.
        attributes: INCLUDED_SESSION_ATTRIBUTES,
        include: [
          {
            model: db.GoalTemplate,
            as: 'goalTemplates',
            attributes: ['standard'],
            through: {
              attributes: [],
            },
          },
          {
            model: db.User,
            as: 'trainers',
            attributes: ['name', 'fullName'],
            through: {
              attributes: [],
            },
            include: [
              {
                model: db.Role,
                as: 'roles',
                attributes: ['name'],
              },
            ],
          },
        ],
        order: [
          ['startDate', 'ASC'],
          ['data.sessionName', 'ASC'],
          ['createdAt', 'ASC'],
        ],
      },
    ],
    where,
    order: [
      ['eventId', 'ASC'],
      ['data.startDate', 'ASC'],
      ['id', 'ASC'],
    ],
    ...(limit ? { limit } : {}),
    ...(offset ? { offset } : {}),
  });

  // Re-derive each session's display dates from the dedicated columns.
  (events || []).forEach((event) => {
    (event.sessionReports ?? []).forEach(injectSessionColumnDates);
  });

  // if a fallbackValue was provided for this key search
  if (events && events.length && fallbackValue) {
    // if key is null or undefined, we assign its value to the fallback value
    return events.map((event) => {
      if (!event.data[key]) {
        // eslint-disable-next-line no-param-reassign
        event.data[key] = fallbackValue;
      }
      return event;
    });
  }

  // otherwise just return the events as-is, or null
  return events || null;
}

/**
 * Updates an existing event. Callers must look the event up (and authorize against it) first;
 * this never creates one, so an event deleted mid-request is not silently recreated.
 * @param id The database id of the event to update.
 * @param request An object containing all fields to be updated for the event.
 *                Required fields: ownerId, regionId, data.
 * @param runAfterCommit Defers best-effort side effects (emails) until the transaction commits.
 * @returns A Promise that resolves to the updated event.
 * @throws {Error} If the specified event does not exist, or required fields are missing.
 */
export async function updateEvent(
  id: number,
  request: UpdateEventRequest,
  runAfterCommit: RunAfterCommit = runNow
): Promise<EventShape> {
  // Lock the row for the caller's transaction so overlapping saves serialize here, and each reads
  // the POCs the previous save committed; otherwise both would email the same newly added POC.
  const event = await EventReportPilot.findOne({
    where: { id },
    lock: Transaction.LOCK.NO_KEY_UPDATE,
  });

  if (!event) {
    throw new Error(`Event ${id} not found`);
  }

  validateFields(request, ['ownerId', 'regionId', 'data']);

  const { ownerId, pocIds, collaboratorIds, regionId, data } = request;

  const { status } = data;

  if (ownerId) {
    const newOwner = await User.findOne({
      where: { id: ownerId },
      attributes: ['id', 'fullName', 'email', 'name'],
      include: [
        {
          model: db.Role,
          as: 'roles',
        },
      ],
    });

    if (newOwner) {
      // update the owner in the data.
      data.owner = newOwner.toJSON();
    }
  }

  const evt = await EventReportPilot.findByPk(id);

  if (status === TRS.COMPLETE && event.status !== status) {
    // enqueue completion notification
    await trEventComplete(evt.toJSON());
  }

  // eventId is an immutable identifier stored in the dedicated `eventId` column,
  // which is the single source of truth. Reject any attempt to change it, and
  // never persist it back into the JSONB `data`.
  const { eventId: requestedEventId, ...incomingData } = data as {
    eventId?: string;
  } & Record<string, unknown>;

  if (requestedEventId && requestedEventId !== evt.eventId) {
    throw new Error('eventId is immutable and cannot be changed');
  }

  // checkUpdateEventBody has already narrowed the request to the schema
  // allowlist, and the TR form round-trips the whole blob back to us
  // (resetFormData spreads `data` into the form, onSave sends getValues() back),
  // so writing the request straight into the column would permanently drop any
  // stored key the allowlist does not declare. Merge over what is stored
  // instead, the same way updateSession does, and drop the hydrated/derived
  // keys that saves predating the schema may have persisted — the strip list in
  // src/routes/events/middleware.ts keeps them out of new requests, but not out
  // of rows already written.
  const {
    sessionReports: _sessionReports,
    id: _storedId,
    version: _version,
    region: _region,
    updatedAt: _storedUpdatedAt,
    createdAt: _storedCreatedAt,
    eventId: _storedEventId,
    ...storedData
  } = (evt.data ?? {}) as Record<string, unknown>;

  const persistedData = { ...storedData, ...incomingData };
  const previousPocIds = event.pocIds ?? [];
  const previousCollaboratorIds = event.collaboratorIds ?? [];

  await evt.update(
    {
      ownerId,
      pocIds,
      collaboratorIds,
      regionId,
      eventId: evt.eventId,
      data: cast(JSON.stringify(persistedData), 'jsonb'),
    },
    { where: { id }, individualHooks: true }
  );

  await notifyNewPocs(
    { id: evt.id, eventId: evt.eventId, ownerId, data: persistedData },
    previousPocIds,
    pocIds,
    runAfterCommit
  );
  await notifyNewCollaborators(
    { id: evt.id, eventId: evt.eventId, ownerId },
    previousCollaboratorIds,
    collaboratorIds,
    runAfterCommit
  );

  // TR-28a and TR-29a: the Event Creator no longer needs to act once the event details are
  // submitted, or once the event is suspended or complete
  const wasEventSubmitted = Boolean((storedData as { eventSubmitted?: boolean }).eventSubmitted);
  const isEventSubmitted = Boolean((persistedData as { eventSubmitted?: boolean }).eventSubmitted);
  const isClosed = ({ status: eventStatus }: { status?: string }) =>
    eventStatus === TRS.SUSPENDED || eventStatus === TRS.COMPLETE;
  const isClosing = isClosed(persistedData) && !isClosed(storedData);
  if ((isEventSubmitted && !wasEventSubmitted) || isClosing) {
    await runInSavepoint(
      () => archiveEventDetailsNotifications(evt.id),
      `Error archiving event details notifications for event ${evt.id}:`
    );
  }

  // TR-9a, TR-10a and TR-11a: sessions can't be submitted while the event is suspended or complete
  if (isClosing) {
    await runInSavepoint(async () => {
      const sessions = await SessionReportPilot.findAll({
        where: { eventId: evt.id },
        attributes: ['id'],
      });
      await Promise.all(sessions.map((session) => archiveSessionDetailsNotifications(session.id)));
    }, `Error archiving session details reminders for event ${evt.id}:`);
  }

  return findEventHelper({ id }) as Promise<EventShape>;
}

export async function findEventByDbId(
  id: number,
  scopes: WhereOptions[] = [{}]
): Promise<EventShape | null> {
  const where = {
    [Op.and]: [{ id }, ...scopes],
  };
  return findEventHelper(where) as Promise<EventShape>;
}

const parseMinimalEventForAlert = (
  event: {
    id: number;
    ownerId: number;
    pocIds: number[];
    collaboratorIds: number[];
    eventId: string;
    data: {
      eventName: string;
      startDate: string;
      endDate: string;
      status: string;
    };
  },
  alertType: 'noSessionsCreated' | 'missingEventInfo' | 'missingSessionInfo' | 'eventNotCompleted',
  sessionName = '--'
): TRAlertShape => ({
  id: event.id,
  eventId: event.eventId,
  eventName: event.data.eventName,
  alertType,
  sessionName,
  isSession: sessionName !== '--',
  sessionId: false,
  ownerId: event.ownerId,
  pocIds: event.pocIds,
  collaboratorIds: event.collaboratorIds,
  endDate: event.data.endDate,
  startDate: event.data.startDate,
  eventStatus: event.data.status,
});

// type for an array of either strings of functions that return a boolean
type TChecker = 'collabComplete' | 'pocComplete' | 'ownerComplete';

// Re-export shared predicates so existing imports from ./services/event keep
// working (e.g. `import { isNationalCenterUser } from '../services/event'`).
// The canonical definitions live in `./eventFlow` to avoid a circular import
// with `../policies/event`.
export {
  FACILITATION_NATIONAL_CENTER,
  isNationalCenterFacilitator,
  isNationalCenterUser,
  NATIONAL_CENTER_ROLE_NAME,
  REGIONAL_PD_WITH_NATIONAL_CENTERS,
} from './eventFlow';

import { isNationalCenterFacilitator, isSessionSubmitted } from './eventFlow';

const checkSessionForCompletion = (
  session: SessionShape,
  event: EventShape,
  checker: TChecker,
  missingSessionInfo: TRAlertShape[]
) => {
  // this checks to see if the session has been completed
  // with a lookup in the form data
  // by the owner or the poc (depending on the checker parameter)
  const sessionValid = !!session.data[checker];

  if (!sessionValid) {
    missingSessionInfo.push({
      id: session.id,
      eventId: event.eventId,
      isSession: true,
      sessionName: session.data.sessionName,
      eventName: event.data.eventName,
      alertType: 'missingSessionInfo',
      ownerId: event.ownerId,
      pocIds: event.pocIds,
      collaboratorIds: event.collaboratorIds,
      endDate: session.data.endDate,
      startDate: session.data.startDate,
      sessionId: session.id,
      eventStatus: event.data.status,
    });
  }
};

async function enrichAlertsWithUserData(alerts: TRAlertShape[]): Promise<TRAlertShape[]> {
  // Collect all unique user IDs from alerts
  const userIds = new Set<number>();
  alerts.forEach((alert) => {
    if (alert.approverId) userIds.add(alert.approverId);
    if (alert.submitterId) userIds.add(alert.submitterId);
    alert.collaboratorIds.forEach((id) => {
      userIds.add(id);
    });
  });

  // If no user IDs to fetch, return alerts as-is
  if (userIds.size === 0) {
    return alerts;
  }

  // Fetch all users in one query
  const users = (await User.findAll({
    where: { id: { [Op.in]: Array.from(userIds) } },
    attributes: ['id', 'name'],
  })) as Array<{ id: number; name: string }>;

  const userMap = new Map(users.map((u) => [u.id, u.name]));

  // Enrich each alert with user data
  return alerts.map((alert) => {
    const enrichedAlert: TRAlertShape = {
      ...alert,
      approverName: alert.approverId ? userMap.get(alert.approverId) : undefined,
      collaboratorNames: alert.collaboratorIds
        .map((id) => userMap.get(id))
        .filter((name): name is string => Boolean(name)),
    };
    return enrichedAlert;
  });
}

export async function getTrainingReportAlerts(
  userId: number | undefined,
  regions: number[] | undefined,
  where: SequelizeWhereOptions[] = []
): Promise<TRAlertShape[]> {
  // get all events that the user is a part of and that are not complete/suspended
  const events = (await findEventHelper(
    {
      [Op.and]: [
        ...where,
        {
          ...// we do not check regions.length here
          // because we want an empty array to apply
          (regions ? { regionId: { [Op.in]: regions } } : {}),
          data: {
            status: {
              [Op.notIn]: [TRS.COMPLETE, TRS.SUSPENDED],
            },
          },
        },
      ],
    },
    true
  )) as EventShape[];

  const alerts = [];

  // missingEventInfo: Missing event info (IST Creator or Collaborator) - 20 days past event start date
  // missingSessionInfo: Missing session info (IST Creator or Collaborator or POC) - 20 days past session start date
  // noSessionsCreated: No sessions created (IST Creator) - 20 days past event start date
  // eventNotCompleted: Event not completed (IST Creator or Collaborator) - 20 days past event end date

  const today = moment().startOf('day');

  // the following three filters are used to determine if the user is the owner, collaborator, or poc
  // or if there is no user, in which case the alert is triggered for everyone
  // this handles both cases: the alerts table in the UI and the email alerts for a given day
  const ownerUserIdFilter = (event: EventShape, user: number | undefined) => {
    if (!user || event.ownerId === user) {
      return true;
    }

    return false;
  };

  const collaboratorUserIdFilter = (event: EventShape, user: number | undefined) => {
    if (!user || event.collaboratorIds.includes(user)) {
      return true;
    }

    return false;
  };

  const pocUserFilter = (event: EventShape, user: number | undefined) => {
    if (!user || event.pocIds.includes(user)) {
      return true;
    }
    return false;
  };

  events.forEach((event: EventShape) => {
    const nineteenDaysAfterStart = parseStoredDate(event.data.startDate)
      .startOf('day')
      .add(19, 'days');
    const nineteenDaysAfterEnd = parseStoredDate(event.data.endDate).startOf('day').add(19, 'days');

    // one alert triggers just for the owner
    if (ownerUserIdFilter(event, userId)) {
      // if we are 20 days past the end date, and the event is not completed
      if (event.data.status !== TRS.COMPLETE && today.isAfter(nineteenDaysAfterEnd)) {
        alerts.push(parseMinimalEventForAlert(event, 'eventNotCompleted'));
      }
    }

    // some alerts only trigger for the owner or the collaborators
    if (ownerUserIdFilter(event, userId) || collaboratorUserIdFilter(event, userId)) {
      // if we are 20 days past the end date and missing event data
      if (today.isAfter(nineteenDaysAfterEnd)) {
        if (!event.data.eventSubmitted) {
          alerts.push(parseMinimalEventForAlert(event, 'missingEventInfo'));
        }
      }

      // if we are 20 days past the start date and there are no sessions
      if (today.isAfter(nineteenDaysAfterStart) && event.sessionReports.length === 0) {
        // and there are no sessions
        alerts.push(parseMinimalEventForAlert(event, 'noSessionsCreated'));
      }

      const sessions = event.sessionReports.filter(
        (session) => session.data.status !== TRS.COMPLETE
      );
      sessions.forEach((session) => {
        if (alerts.find((alert) => alert.isSession && alert.id === session.id)) return;
        // Submitted sessions belong to the approval workflow alerts below.
        if (isSessionSubmitted(event, session)) return;
        const nineteenDaysAfterSessionStart = parseStoredDate(session.data.startDate)
          .startOf('day')
          .add(19, 'days');
        if (today.isAfter(nineteenDaysAfterSessionStart)) {
          if (isNationalCenterFacilitator(event, session)) {
            // In the national center facilitation flow, owner-side completion is tracked via
            // ownerComplete and collaborator-side via collabComplete. Pick
            // the checker for this user's role; when no user is provided
            // (system-wide alerts), check ownerComplete first and fall back
            // to collabComplete (the existing per-session dedupe ensures at
            // most one alert per session per pass).
            const checkers: TChecker[] = [];
            if (userId) {
              if (event.ownerId === userId) checkers.push('ownerComplete');
              if (event.collaboratorIds.includes(userId)) checkers.push('collabComplete');
            } else {
              checkers.push('ownerComplete', 'collabComplete');
            }
            for (const checker of checkers) {
              if (alerts.find((alert) => alert.isSession && alert.id === session.id)) break;
              checkSessionForCompletion(session, event, checker, alerts);
            }
          } else {
            checkSessionForCompletion(session, event, 'collabComplete', alerts);
          }
        }
      });
    }

    // the other event triggers for everyone
    if (pocUserFilter(event, userId)) {
      const sessions = event.sessionReports.filter(
        (session) => session.data.status !== TRS.COMPLETE
      );

      sessions.forEach((session) => {
        // Skip if already have an alert for this session (from owner/collab checks or approval workflow)
        if (alerts.find((alert) => alert.isSession && alert.id === session.id)) return;
        // Submitted sessions belong to the approval workflow alerts below.
        if (isSessionSubmitted(event, session)) return;
        // In the national center facilitation flow (Regional PD w/ NC + facilitation = national_center),
        // POC is not part of submission — the Regional owner fills the POC-side
        // pages and tracks completion via ownerComplete. pocComplete is read by
        // truthiness: a missing key and an explicit false (e.g. from a form
        // default) both mean the POC has nothing outstanding, so skip the alert.
        // A POC who created and submitted the session has pocComplete: true,
        // so there is nothing to alert on either way.
        if (isNationalCenterFacilitator(event, session) && !session.data.pocComplete) {
          return;
        }
        const nineteenDaysAfterSessionStart = parseStoredDate(session.data.startDate)
          .startOf('day')
          .add(19, 'days');
        if (today.isAfter(nineteenDaysAfterSessionStart)) {
          // eslint-disable-next-line no-restricted-syntax
          checkSessionForCompletion(session, event, 'pocComplete', alerts);
        }
      }); // for each session
    }

    // Add approval workflow alerts
    event.sessionReports.forEach((session) => {
      // Skip if already have an alert for this session
      if (alerts.find((alert) => alert.isSession && alert.id === session.id)) return;
      if (session.data.status === TRS.COMPLETE) return;

      // Check for waitingForApproval - session submitted and awaiting approver review
      // Use the policy's submission rule so stale flags from another workflow don't count
      const isSubmitted = isSessionSubmitted(event, session);

      if (isSubmitted && ![REPORT_STATUSES.NEEDS_ACTION].includes(session.data.status)) {
        const isSubmitter = session.submitterId === userId;
        const isApprover = session.approverId === userId;

        // Show to submitter and approver only
        if (!userId || isSubmitter || isApprover) {
          alerts.push({
            id: session.id,
            eventId: event.eventId,
            isSession: true,
            sessionName: session.data.sessionName,
            eventName: event.data.eventName,
            alertType: 'waitingForApproval',
            ownerId: event.ownerId,
            pocIds: event.pocIds,
            collaboratorIds: event.collaboratorIds,
            endDate: session.data.endDate,
            startDate: session.data.startDate,
            sessionId: session.id,
            eventStatus: event.data.status,
            approverId: session.approverId,
            submitterId: session.submitterId,
          });
        }
      }

      // Check for changesNeeded - approver sent session back for edits
      // This is when status is NEEDS_ACTION
      const needsChanges = session.data && session.data.status === REPORT_STATUSES.NEEDS_ACTION;

      if (needsChanges) {
        const isSubmitter = session.submitterId === userId;

        // Show to submitter only
        if (!userId || isSubmitter) {
          alerts.push({
            id: session.id,
            eventId: event.eventId,
            isSession: true,
            sessionName: session.data.sessionName,
            eventName: event.data.eventName,
            alertType: 'changesNeeded',
            ownerId: event.ownerId,
            pocIds: event.pocIds,
            collaboratorIds: event.collaboratorIds,
            endDate: session.data.endDate,
            startDate: session.data.startDate,
            sessionId: session.id,
            eventStatus: event.data.status,
            approverId: session.approverId,
            submitterId: session.submitterId,
          });
        }
      }
    });
  }); // for each event

  // Enrich alerts with user names before returning
  return enrichAlertsWithUserData(alerts);
}

export async function getTrainingReportAlertsForUser(
  userId: number,
  regions: number[]
): Promise<TRAlertShape[]> {
  const where = {
    [Op.or]: [
      {
        ownerId: userId,
      },
      {
        collaboratorIds: {
          [Op.contains]: [userId],
        },
      },
      {
        pocIds: {
          [Op.contains]: [userId],
        },
      },
      {
        id: {
          [Op.in]: sequelize.literal(
            `(SELECT "eventId" FROM "SessionReportPilots" srp WHERE srp."approverId" = ${userId})`
          ),
        },
      },
    ],
  } as SequelizeWhereOptions;

  return getTrainingReportAlerts(userId, regions, [where]);
}

export async function findEventBySmartsheetId(
  eventId: string,
  scopes: WhereOptions[] = [{}],
  options: { includeSessions?: boolean } = {}
): Promise<EventShape | null> {
  const where = {
    [Op.and]: [
      {
        eventId: {
          [Op.eq]: eventId,
        },
      },
      ...scopes,
    ],
  };
  return findEventHelper(where, false, options) as Promise<EventShape>;
}

export async function findEventsByOwnerId(id: number): Promise<EventShape[] | null> {
  return findEventHelper({ ownerId: id }, true) as Promise<EventShape[]>;
}

export async function findEventsByPocId(id: number): Promise<EventShape[] | null> {
  return findEventHelper({ pocIds: id }, true) as Promise<EventShape[]>;
}

export async function findEventsByCollaboratorId(id: number): Promise<EventShape[] | null> {
  return findEventHelper({ collaboratorIds: [id] }, true) as Promise<EventShape[]>;
}

export async function findEventsByRegionId(id: number): Promise<EventShape[] | null> {
  return findEventHelper({ regionId: id }, true) as Promise<EventShape[]>;
}

/**
 * All users with region access can see all sessions now.
 * Parameters are kept for backwards compatibility but are no longer used.
 * @param event - The event containing sessions
 * @param _userId - The user ID (unused)
 * @param _isAdmin - Whether the user is an admin (unused)
 * @returns EventShape with all sessions
 */
export function filterEventSessions(
  event: EventShape,
  _userId: number,
  _isAdmin = false
): EventShape {
  return event;
}

export async function findAllEvents(): Promise<EventShape[]> {
  return EventReportPilot.findAll({
    attributes: ['id', 'ownerId', 'pocIds', 'collaboratorIds', 'regionId', 'data'],
    raw: true,
  });
}

const splitPipe = (str: string) =>
  str
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);

const mappings: Record<string, string> = {
  Audience: 'eventIntendedAudience',
  'Event Creator': 'creator',
  'Edit Title': 'eventName',
  'Event Duration': 'trainingType',
  'Event Duration/#NC Days of Support': 'trainingType',
  'Event Duration/# NC Days of Support': 'trainingType',
  'Event ID': 'eventId',
  'Overall Vision/Goal for the PD Event': 'vision',
  'Event Approach': 'trainingType',
  'Vision/Goal/Outcomes for the PD Event': 'vision',
  'Vision/Outcomes for the PD Event': 'vision',
  'Reason for Activity': 'reasons',
  'Target Population(s)': 'targetPopulations',
  'Event Organizer - Type of Event': 'eventOrganizer',
  'IST Name:': 'istName',
  'IST Name': 'istName',
  'State/Territory Invited': 'additionalStates',
};

const toSplit = ['targetPopulations', 'reasons', 'additionalStates'];

const replacements: Record<string, string> = {
  'Preschool (ages 3-5)': 'Preschool Children (ages 3-5)',
  'Pregnant Women/Pregnant People': 'Expectant families',
  'Pregnant Women': 'Expectant families',
};

const applyReplacements = (value: string) => replacements[value] || value;

export const mapLineToData = (line: Record<string, string>) => {
  const data: Record<string, unknown> = {};

  Object.keys(line).forEach((key) => {
    // Only process the key if it exists in the mappings.
    if (Object.keys(mappings).includes(key)) {
      const mappedKey = mappings[key] || key;
      data[mappedKey] = toSplit.includes(mappedKey)
        ? splitPipe(line[key]).map(applyReplacements)
        : line[key];
    }
  });

  return data;
};

export const checkUserExists = async (key: 'email' | 'name', value: string) => {
  const user = await db.User.findOne({
    where: {
      [key]: {
        [Op.iLike]: value,
      },
    },
    include: [
      {
        model: db.Permission,
        as: 'permissions',
      },
      {
        model: db.Role,
        as: 'roles',
      },
    ],
  });

  if (!user) {
    throw new Error(`User with ${key}: ${value} does not exist`);
  }
  return user;
};

export const checkUserExistsByNationalCenter = async (identifier: string) => {
  const user = await db.User.findOne({
    attributes: ['id', 'name'],
    include: [
      {
        model: db.Permission,
        as: 'permissions',
      },
      {
        attributes: ['name'],
        model: db.NationalCenter,
        as: 'nationalCenters',
        where: {
          name: identifier,
        },
        required: true,
      },
    ],
  });

  if (!user) throw new Error(`User associated with National Center: ${identifier} does not exist`);
  return user;
};

const checkUserExistsByName = async (name: string) => checkUserExists('name', name);

const checkUserExistsByEmail = async (email: string) => checkUserExists('email', email);

const checkEventExists = async (eventId: string) => {
  const event = await db.EventReportPilot.findOne({
    attributes: ['id'],
    where: { eventId },
  });

  if (event) throw new Error(`Event ${eventId} already exists`);
};

const VALID_STATE_NAMES = [
  ...new Set(ALL_STATES_FLATTENED.map(({ label }) => label.split('(')[0].trim())),
];

const validateStates = (states: Set<string>) => {
  Array.from(states).forEach((state) => {
    if (!VALID_STATE_NAMES.includes(state)) {
      throw new Error(`State not valid: ${state}`);
    }
  });
  return states;
};

export async function csvImport(buffer: Buffer) {
  const skipped: string[] = [];
  const errors: string[] = [];

  let parsed: Record<string, string>[];
  try {
    parsed = parse(buffer, { skipEmptyLines: true, columns: true });
  } catch (error) {
    errors.push(`CSV parse error: ${error.message}`);
    return { count: 0, skipped, errors };
  }

  const results = parsed.map(async (line: Record<string, string>) => {
    try {
      const cleanLine = Object.fromEntries(
        Object.entries(line).map(([key, value]) => [key.trim(), value.trim()])
      );

      const eventId = cleanLine['Event ID'];

      // If the eventId doesn't start with the prefix R and two numbers, it's invalid.
      const match = eventId.match(/^R\d{2}/i);
      if (match === null) {
        skipped.push(`Invalid "Event ID" format expected R##-TR-#### received ${eventId}`);
        return false;
      }

      await checkEventExists(eventId);

      // Validate audience else skip.
      if (!EVENT_AUDIENCE.includes(cleanLine.Audience)) {
        skipped.push(
          `Value "${cleanLine.Audience || ''}" is invalid for column "Audience". Must be of one of ${EVENT_AUDIENCE.join(', ')}: ${eventId}`
        );
        return false;
      }

      const regionId = Number(eventId.split('-')[0].replace(/\D/g, '').replace(/^0+/, ''));

      const creator = cleanLine['IST/Creator'] || cleanLine.Creator || cleanLine['Event Creator'];
      if (!creator) {
        errors.push(`No creator listed on import for ${eventId}`);
        return false;
      }
      let owner: { name: string; id: number };
      if (creator) {
        owner = await checkUserExistsByEmail(creator);

        const policy = new EventReport(owner, {
          regionId,
        });

        if (!policy.canWriteInRegion()) {
          errors.push(`User ${creator} does not have permission to write in region ${regionId}`);
          return false;
        }
      }

      const pocs = [];

      if (cleanLine['Designated POC for Event/Request']) {
        const pocNames = cleanLine['Designated POC for Event/Request']
          .split('/')
          .map((name) => name.trim());
        // eslint-disable-next-line no-restricted-syntax
        for await (const pocName of pocNames) {
          const poc = await checkUserExistsByName(pocName);
          const policy = new EventReport(poc, {
            regionId,
          });

          if (!policy.hasPocInRegion()) {
            errors.push(`User ${pocName} does not have POC permission in region ${regionId}`);
            return false;
          }
          pocs.push(poc.id);
        }
      }

      const organizer = cleanLine['Event Organizer - Type of Event'];
      if (
        ![
          'Regional PD Event (with National Centers)',
          'Regional TTA Hosted Event (no National Centers)',
        ].includes(organizer)
      ) {
        errors.push(
          `Event Organizer "${organizer}" is not valid for import: ${eventId}. Valid options are "Regional PD Event (with National Centers)" or "Regional TTA Hosted Event (no National Centers)"`
        );
        return false;
      }

      const data = mapLineToData(cleanLine);

      // right now the valid values in the CSV are 'Recipients' and 'Regional office/TTA', and the form expects
      // the values to be 'recipients' and 'regional-office-tta', so this will transform the values to match
      // so the form is correctly populated
      data.eventIntendedAudience = (data.eventIntendedAudience as string)
        .replace(/ |\//g, '-')
        .toLowerCase();

      // Reasons, remove duplicates and invalid values.
      data.reasons = [...new Set(data.reasons as string[])].filter((reason) =>
        REASONS.includes(reason)
      );

      // Target Populations, remove duplicates and invalid values.
      const allTargetPopulations = [...TARGET_POPULATIONS, ...EVENT_TARGET_POPULATIONS];
      const filteredTargetPopulations = [...new Set(data.targetPopulations as string[])].filter(
        (target) => allTargetPopulations.includes(target)
      );
      if (!filteredTargetPopulations.length) {
        throw new Error(`'Target populations' is required for Event ID "${eventId}".`);
      }
      data.targetPopulations = filteredTargetPopulations;

      // Additional States Involved, remove duplicates.
      data.additionalStates = [...validateStates(new Set(data.additionalStates as string[]))];

      // The event display id is stored solely in the dedicated `eventId` column
      // (the single source of truth); it is not persisted back into the JSONB `data`.
      delete data.eventId;

      const created = await db.EventReportPilot.create({
        collaboratorIds: [],
        ownerId: owner.id,
        regionId,
        pocIds: pocs,
        eventId,
        data: sequelize.cast(JSON.stringify(data), 'jsonb'),
        imported: sequelize.cast(JSON.stringify(cleanLine), 'jsonb'),
        version: EVENT_REPORT_PILOT_VERSION,
      });

      await notifyEventImported(created, runNow);
      await notifyNewPocs(created, [], pocs, runNow);

      return true;
    } catch (error) {
      const message = (error.message || '').replace(/\/t/g, '');
      if (message.startsWith('User')) {
        errors.push(message);
      } else if (error.message.startsWith('Event')) {
        skipped.push(line['Event ID']);
      } else {
        // Push other errors to errors array
        errors.push(message);
      }
      return false;
    }
  });

  const count = (await Promise.all(results)).filter(Boolean).length;

  return {
    count,
    skipped,
    errors,
  };
}
