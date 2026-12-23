import { ALL_STATES_FLATTENED, REPORT_STATUSES, TRAINING_REPORT_STATUSES } from '@ttahub/common';
import moment from 'moment';
import { cast, type Model, Op } from 'sequelize';
import type { Cast } from 'sequelize/types/utils';
import { getActivityReportParticipantCount } from '../lib/activityReportParticipantCount';
import parseDate from '../lib/date';
import {
  trSessionResubmitted,
  trSessionSubmittedForApproval,
  trSessionSubmittedToCollaborators,
} from '../lib/mailer';
import runInSavepoint from '../lib/runInSavepoint';
import { auditLogger } from '../logger';
import db, { sequelize } from '../models';
import filtersToScopes from '../scopes';
import { findEventByDbId, findEventBySmartsheetId } from './event';
import { isSessionSubmitted } from './eventFlow';
import { removeOrphanedFiles } from './files';
import {
  archiveSessionNeedsActionNotifications,
  archiveSessionSubmittedNotifications,
  createNotificationForSessionSubmittedCollaborators,
  createSessionNeedsActionNotification,
  createSessionNeedsActionNotificationForCollaborators,
  createSessionNeedsActionNotificationForPocs,
  createSessionResubmittedNotifications,
  createSessionSubmittedNotification,
} from './notifications/trainingReport';
import type { EventShape, SessionShape } from './types/event';
import type {
  GetSessionReportsForRecipientParams,
  GetSessionReportsParams,
  GetSessionReportsResponse,
  SessionReportShape,
  SessionReportSortSortMap,
} from './types/sessionReport';

const {
  SessionReportPilot,
  EventReportPilot,
  SessionReportPilotFile,
  SessionReportPilotSupportingAttachment,
  SessionReportPilotGoalTemplate,
  SessionReportPilotTrainer,
  Grant,
} = db;

// Completion flags (and their audit fields) for every workflow side. Facilitation
// determines which of these apply, so they are all cleared when it changes.
export const SESSION_COMPLETION_KEYS = ['ownerComplete', 'collabComplete', 'pocComplete'] as const;

const SESSION_COMPLETION_AUDIT_KEYS = SESSION_COMPLETION_KEYS.flatMap((key) => [
  `${key}Id`,
  `${key}Date`,
]);

/**
 * True when an update changes the session's facilitation. Facilitation picks both
 * the completion workflow and the approver candidates, so a change invalidates them.
 */
export const isFacilitationChange = (
  existingData: Record<string, unknown>,
  incomingData: Record<string, unknown>
): boolean =>
  Object.hasOwn(incomingData, 'facilitation') &&
  (incomingData.facilitation ?? '') !== (existingData.facilitation ?? '');

/**
 * Returns a copy of session data with every completion flag reset, used when
 * facilitation changes so the session restarts in the new workflow.
 */
export const resetSessionCompletion = (data: Record<string, unknown>): Record<string, unknown> => {
  const reset = { ...data };
  SESSION_COMPLETION_KEYS.forEach((key) => {
    reset[key] = false;
  });
  SESSION_COMPLETION_AUDIT_KEYS.forEach((key) => {
    delete reset[key];
  });
  return reset;
};

type WhereOptions = {
  id?: number;
  eventId?: number;
  data?: unknown;
};

// Hydrated associations (the parent event record and the approver user record)
// are returned to the client as separate associations and must never be persisted
// back into the session's JSONB `data` column. Storing them creates a stale,
// duplicate source of truth. This is a server-side backstop so no client payload
// can reintroduce the duplication regardless of how the form serializes its state.
export const SESSION_ASSOCIATION_KEYS = ['approver', 'event'] as const;

export const removeAssociationsFromData = (data: unknown): Record<string, unknown> => {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return {};
  }

  const cleaned: Record<string, unknown> = { ...(data as Record<string, unknown>) };
  for (const key of SESSION_ASSOCIATION_KEYS) {
    delete cleaned[key];
  }
  return cleaned;
};

const normalizeStates = (states: string[] | undefined): string[] => {
  return (states || [])
    .map((state: string) => {
      const match = state.match(/\(([^)]+)\)/);
      const key = match ? match[1] : state;
      const normalizedState = ALL_STATES_FLATTENED.find((s: { label: string; value: string }) =>
        s.label.includes(key)
      );
      return normalizedState?.value || null;
    })
    .filter((code: string | null) => code !== null) as string[];
};

const userInclude = (as: string) => ({
  model: db.User,
  as,
  attributes: ['fullName', 'name', 'id'],
  include: [
    {
      model: db.Role,
      as: 'roles',
      attributes: ['name'],
    },
  ],
});

const updateSessionReportRelatedModels = async (
  sessionReportId: number,
  joinTableModel: typeof SessionReportPilotGoalTemplate,
  relatedModelForeignKey: string,
  relatedModelForeignKeyIds: number[]
) => {
  // First, remove any existing associations not in the new list.
  await joinTableModel.destroy({
    where: {
      sessionReportPilotId: sessionReportId,
      [relatedModelForeignKey]: { [Op.notIn]: relatedModelForeignKeyIds },
    },
  });

  // Next, add new associations.
  const existingAssociations = await joinTableModel.findAll({
    attributes: ['id', relatedModelForeignKey],
    where: {
      sessionReportPilotId: sessionReportId,
      [relatedModelForeignKey]: { [Op.in]: relatedModelForeignKeyIds },
    },
  });

  const existingForeignKeyIds = existingAssociations.map(
    (assoc: { [key: string]: number }) => assoc[relatedModelForeignKey]
  );

  const newAssociations = relatedModelForeignKeyIds
    .filter((key) => !existingForeignKeyIds.includes(key))
    .map((key) => ({
      sessionReportPilotId: sessionReportId,
      [relatedModelForeignKey]: key,
    }));

  if (newAssociations.length > 0) {
    await joinTableModel.bulkCreate(newAssociations, {
      individualHooks: true,
      ignoreDuplicates: true,
    });
  }
};

export const validateFields = (request, requiredFields: string[]) => {
  const missingFields = requiredFields.filter((field) => !request[field]);

  if (missingFields.length) {
    throw new Error(`Missing required fields: ${missingFields.join(', ')}`);
  }
};

export async function destroySession(id: number): Promise<void> {
  const where = { sessionReportPilotId: id };
  const [sessionFiles, supportingAttachments] = await Promise.all([
    SessionReportPilotFile.findAll({ attributes: ['fileId'], where, raw: true }),
    SessionReportPilotSupportingAttachment.findAll({ attributes: ['fileId'], where, raw: true }),
  ]);

  // Delete file links and supporting attachments, then any files nothing else uses.
  await SessionReportPilotFile.destroy({ where });
  await SessionReportPilotSupportingAttachment.destroy({ where });
  await removeOrphanedFiles([...sessionFiles, ...supportingAttachments].map((f) => f.fileId));

  await runInSavepoint(
    () => archiveSessionNeedsActionNotifications(id),
    `Error archiving session needs action notifications for session ${id}:`
  );

  // deleted before approval, so the approver no longer needs to act
  await runInSavepoint(
    () => archiveSessionSubmittedNotifications(id),
    `Error archiving session submitted notifications for session ${id}:`
  );

  // Delete session. individualHooks runs beforeDestroy, which refuses to delete a session
  // on a completed Training Report; the route's transaction then rolls back the deletes above.
  await SessionReportPilot.destroy({ where: { id }, individualHooks: true });
}

// eslint-disable-next-line max-len
export async function findSessionHelper(
  where: WhereOptions,
  plural = false
): Promise<SessionReportShape | SessionReportShape[] | null> {
  const query = {
    attributes: [
      'id',
      'eventId',
      'data',
      'updatedAt',
      'approverId',
      'submitterId',
      'submitted',
      'startDate',
      'endDate',
    ],
    where,
    order: [['startDate', 'ASC']],
    include: [
      {
        model: db.File,
        as: 'files',
      },
      {
        model: EventReportPilot,
        as: 'event',
      },
      {
        model: db.File,
        as: 'supportingAttachments',
      },
      {
        model: db.GoalTemplate,
        as: 'goalTemplates',
        attributes: ['id', 'standard'],
        through: { attributes: [] }, // exclude join table attributes
      },
      {
        ...userInclude('trainers'),
        through: { attributes: [] }, // exclude join table attributes
      },
      userInclude('approver'),
      userInclude('submitter'),
    ],
  };

  const session = plural
    ? await SessionReportPilot.findAll(query)
    : await SessionReportPilot.findOne(query);

  if (!session) {
    return null;
  }

  if (Array.isArray(session)) {
    return (session as Model[]).map((s) => {
      const sd = s.get('startDate') as string | null;
      const ed = s.get('endDate') as string | null;
      const plain = s.get({ plain: true }) as SessionShape & { event: EventShape };
      return {
        ...plain,
        submitted: isSessionSubmitted(plain.event, plain),
        data: {
          ...((s.get('data') as Record<string, unknown>) ?? {}),
          startDate: sd ? moment(sd, 'YYYY-MM-DD').format('MM/DD/YYYY') : '',
          endDate: ed ? moment(ed, 'YYYY-MM-DD').format('MM/DD/YYYY') : '',
        },
      };
    }) as unknown as SessionReportShape[];
  }

  const eventId = session?.event?.eventId ?? null;

  const startDate = session?.startDate
    ? moment(session.startDate as string, 'YYYY-MM-DD').format('MM/DD/YYYY')
    : '';
  const endDate = session?.endDate
    ? moment(session.endDate as string, 'YYYY-MM-DD').format('MM/DD/YYYY')
    : '';

  return {
    id: session?.id,
    eventId,
    data: {
      ...((session?.data as Record<string, unknown>) ?? {}),
      startDate,
      endDate,
    },
    files: session?.files ?? [],
    supportingAttachments: session?.supportingAttachments ?? [],
    goalTemplates: session?.goalTemplates ?? [],
    updatedAt: session?.updatedAt,
    event: session?.event,
    approverId: session?.approverId ?? null,
    approver: session?.approver ?? null,
    submitted: isSessionSubmitted(
      session?.event as unknown as EventShape,
      session as unknown as SessionShape
    ),
    submitterId: session?.submitterId ?? null,
    submitter: session?.submitter ?? null,
    trainers: session?.trainers ?? [],
  };
}

export async function createSession(request) {
  validateFields(request, ['eventId', 'data']);

  const { eventId, data } = request;

  const event = await findEventByDbId(eventId);

  if (!event) {
    throw new Error(`Event with id ${eventId} not found`);
  }

  const cleanData = removeAssociationsFromData(data);
  const { startDate, endDate, ...restData } = cleanData;

  const created = await SessionReportPilot.create(
    {
      eventId: event.id,
      startDate: parseDate(startDate as string),
      endDate: parseDate(endDate as string),
      data: cast(
        JSON.stringify({
          ...restData,
          reviewStatus: REPORT_STATUSES.DRAFT,
          additionalStates: event.data.additionalStates || [],
          additionalRegions: event.data.additionalRegions || [],
        }),
        'jsonb'
      ),
    },
    {
      individualHooks: true,
    }
  );

  return findSessionHelper({ id: created.dataValues.id }) as Promise<SessionReportShape>;
}

/**
 * @param runAfterCommit Defers best-effort side effects (emails) until the request's
 * transaction commits, so their queries can't abort it. Route handlers pass
 * onTransactionCommitted; the default runs the work immediately.
 * @param actorId The user saving the session, who isn't notified about their own resubmission.
 */
export async function updateSession(
  id: number,
  request,
  runAfterCommit: (work: () => Promise<void>) => void | Promise<void> = (work) => work(),
  actorId?: number
) {
  validateFields(request, ['eventId', 'data']);

  const session = await SessionReportPilot.findOne({
    where: { id },
  });

  if (!session) {
    // request.eventId is the event's display (Smartsheet) ID, the same ID callers authorize
    // against, so resolve it here rather than letting createSession treat it as a database ID.
    const targetEvent = await findEventBySmartsheetId(String(request.eventId));
    if (!targetEvent) {
      throw new Error(`Event with display ID ${request.eventId} not found`);
    }
    return createSession({ ...request, eventId: targetEvent.id });
  }

  // A session's event is fixed at creation; the client-supplied eventId is never
  // used to move a session to another event.
  const {
    data: { approverId, goalTemplates, submitterId, trainers, ...data },
  } = request;

  // Combine existing session data with new data. The dedicated startDate/endDate
  // columns are the source of truth; the JSONB `data` keeps a mirror that is
  // re-derived from the columns on read (see findSessionHelper).
  const existingData = session.data as Record<string, unknown>;
  const { startDate, endDate, ...restExistingData } = existingData;
  const cleanIncomingData = removeAssociationsFromData(data);
  const {
    startDate: incomingStartDate,
    endDate: incomingEndDate,
    ...restIncomingData
  } = cleanIncomingData;
  const facilitationChanged = isFacilitationChange(restExistingData, restIncomingData);
  const mergedData = { ...restExistingData, ...restIncomingData };
  // Changing facilitation switches workflows, so stale completion flags and an
  // approver chosen from the old candidate list must not carry over.
  const newData = facilitationChanged ? resetSessionCompletion(mergedData) : mergedData;

  const event = await findEventByDbId(session.eventId as number);
  if (!event) {
    throw new Error(`Event with database ID ${session.eventId} for session ${id} not found`);
  }

  const hasStartDate = Object.hasOwn(cleanIncomingData, 'startDate');
  const hasEndDate = Object.hasOwn(cleanIncomingData, 'endDate');

  const update = {
    startDate: hasStartDate
      ? (parseDate(incomingStartDate as string | null | undefined) as Date | null)
      : (session.get('startDate') as unknown as Date | null),
    endDate: hasEndDate
      ? (parseDate(incomingEndDate as string | null | undefined) as Date | null)
      : (session.get('endDate') as unknown as Date | null),
  } as {
    approverId?: number | null;
    submitterId?: number;
    startDate?: Date | null;
    endDate?: Date | null;
    submittedAt?: Date;
    needsActionAt?: Date;
    data: Cast;
  };

  if (facilitationChanged) {
    update.approverId = null;
  } else if (approverId) {
    update.approverId = Number(approverId);
  }

  if (submitterId) {
    update.submitterId = Number(submitterId);
  }

  // A first submission sends TR-3a and TR-3c; later ones send TR-5a, TR-5c and TR-6c. `hasBeenSubmitted` is sticky:
  // facilitation changes clear completion flags and the approver, and participant
  // submits overwrite status, so neither tells us whether the session was ever submitted.
  const wasSubmitted = isSessionSubmitted(event, {
    approverId: session.approverId,
    data: existingData,
  } as unknown as SessionShape);
  const isSubmitted = isSessionSubmitted(event, {
    approverId: update.approverId !== undefined ? update.approverId : session.approverId,
    data: newData,
  } as unknown as SessionShape);
  // wasSubmitted and NEEDS_ACTION cover sessions submitted before the marker existed
  const hasBeenSubmitted =
    Boolean(existingData.hasBeenSubmitted) ||
    wasSubmitted ||
    existingData.status === REPORT_STATUSES.NEEDS_ACTION;
  const isFirstSubmission = isSubmitted && !hasBeenSubmitted;

  if (hasBeenSubmitted || isSubmitted) {
    newData.hasBeenSubmitted = true;
  }

  const wasNeedsAction = existingData.status === REPORT_STATUSES.NEEDS_ACTION;
  const isNeedsAction = newData.status === REPORT_STATUSES.NEEDS_ACTION;
  const wasComplete = existingData.status === TRAINING_REPORT_STATUSES.COMPLETE;
  const isComplete = newData.status === TRAINING_REPORT_STATUSES.COMPLETE;

  // submitted, or resubmitted after changes were requested. A session reset by a facilitation
  // change can leave needs action before it is complete, so being submitted again counts too.
  const isSubmission = isSubmitted && !isNeedsAction && (wasNeedsAction || !wasSubmitted);
  const isResubmission = isSubmission && !isFirstSubmission && !isComplete;

  const newApproverId = update.approverId !== undefined ? update.approverId : session.approverId;
  const approverChanged = newApproverId !== session.approverId;
  // an admin handed a session awaiting review to a different approver; the work is still
  // done, so it stays submitted and the new approver is asked to review it
  const isReassigned =
    wasSubmitted && isSubmitted && approverChanged && !isNeedsAction && !isComplete;

  if (isSubmission || isReassigned) {
    // read by the TR-21 digest
    update.submittedAt = new Date();
  }

  if (isNeedsAction && !wasNeedsAction) {
    // read by the TR-22 digest
    update.needsActionAt = new Date();
  }

  update.data = cast(JSON.stringify(newData), 'jsonb');

  await SessionReportPilot.update(update, {
    where: { id },
    individualHooks: true,
  });

  if (isFirstSubmission) {
    // TR-3a: the approver needs to review the session
    await runInSavepoint(
      () =>
        createSessionSubmittedNotification(event, {
          id,
          approverId: newApproverId,
          data: newData as { sessionName?: string },
        }),
      `Error creating session submitted approver notification for session ${id}:`
    );

    await runInSavepoint(
      () =>
        createNotificationForSessionSubmittedCollaborators(event, {
          id,
          data: newData as { sessionName?: string },
        }),
      `Error creating session submitted notifications for session ${id}:`
    );

    // TR-3d: the mailer catches its own errors, but a failed query would still abort the
    // request transaction (CLS), so send only after the session is committed
    await runAfterCommit(() => trSessionSubmittedToCollaborators(event, { id, data: newData }));
  }

  // a facilitation reset or approver change can leave the status untouched, so the former
  // approver's alert must be archived on those too
  const isWithdrawn = wasSubmitted && (!isSubmitted || approverChanged);

  if ((isNeedsAction && !wasNeedsAction) || (isComplete && !wasComplete) || isWithdrawn) {
    // the approver approved the session, requested changes, or can no longer review it,
    // so they no longer need to act
    await runInSavepoint(
      () => archiveSessionSubmittedNotifications(id),
      `Error archiving session submitted notifications for session ${id}:`
    );
  }

  if (isResubmission) {
    // created after the archiving above, which would clear it when the approver also changed
    const resubmittedSession = {
      id,
      approverId: newApproverId,
      data: newData as { sessionName?: string },
    };
    // TR-5a: the approver needs to review the session again
    await runInSavepoint(
      () => createSessionSubmittedNotification(event, resubmittedSession, { isResubmission: true }),
      `Error creating session resubmitted approver notification for session ${id}:`
    );
    // TR-5c for collaborators, TR-6c for the Event Creator and Regional points of contact
    await runInSavepoint(
      () => createSessionResubmittedNotifications(event, resubmittedSession, actorId),
      `Error creating session resubmitted notifications for session ${id}:`
    );
    // TR-5b, TR-5d and TR-6d: sent after the commit for the same reason as TR-3d
    await runAfterCommit(() => trSessionResubmitted(event, resubmittedSession, actorId));
  } else if (isReassigned) {
    // TR-3a for the new approver, created after the former approver's alert is archived
    await runInSavepoint(
      () =>
        createSessionSubmittedNotification(event, {
          id,
          approverId: newApproverId,
          data: newData as { sessionName?: string },
        }),
      `Error creating session submitted approver notification for session ${id}:`
    );
  }

  if (isFirstSubmission || (isReassigned && !isResubmission)) {
    // TR-3b: sent after the commit for the same reason as TR-3d
    await runAfterCommit(() =>
      trSessionSubmittedForApproval(event, { id, approverId: newApproverId, data: newData })
    );
  }

  if (isNeedsAction && !wasNeedsAction) {
    // the approver requested changes: TR-4a for the owner, TR-4c for collaborators, TR-4e for
    // Regional points of contact
    const needsActionSession = {
      id,
      approverId: update.approverId !== undefined ? update.approverId : session.approverId,
      data: newData as { sessionName?: string },
    };
    await runInSavepoint(
      () => createSessionNeedsActionNotification(event, needsActionSession),
      `Error creating session needs action notifications for session ${id}:`
    );
    await runInSavepoint(
      () => createSessionNeedsActionNotificationForCollaborators(event, needsActionSession),
      `Error creating session needs action collaborator notifications for session ${id}:`
    );
    await runInSavepoint(
      () => createSessionNeedsActionNotificationForPocs(event, needsActionSession),
      `Error creating session needs action POC notifications for session ${id}:`
    );
  } else if (isSubmission) {
    // resubmitted, so the owner no longer needs to act
    await runInSavepoint(
      () => archiveSessionNeedsActionNotifications(id),
      `Error archiving session needs action notifications for session ${id}:`
    );
  }

  if (goalTemplates) {
    await updateSessionReportRelatedModels(
      id,
      SessionReportPilotGoalTemplate,
      'goalTemplateId',
      goalTemplates.map((template: { id: number }) => template.id)
    );
  }

  if (trainers) {
    await updateSessionReportRelatedModels(
      id,
      SessionReportPilotTrainer,
      'userId',
      trainers
        .map((trainer: { id: number | 'other' }) => trainer.id)
        .filter((id: number | 'other') => id !== 'other')
    );
  }

  return findSessionHelper({ id }) as Promise<SessionReportShape>;
}

export async function findSessionById(id: number): Promise<SessionReportShape> {
  return findSessionHelper({ id }) as Promise<SessionReportShape>;
}

export async function findSessionsByEventId(eventId): Promise<SessionReportShape[]> {
  return findSessionHelper({ eventId }, true) as Promise<SessionReportShape[]>;
}

export async function getPossibleSessionParticipants(
  sessionReportId: number
): Promise<{ id: number; name: string }[]> {
  const where = {
    status: 'Active',
  } as {
    status: string;
    regionId?: { [Op.in]: number[] };
    [Op.or]?: {
      regionId?: { [Op.in]: number[] };
      '$grants.stateCode$'?: string[];
    }[];
  };

  const event = await db.EventReportPilot.findOne({
    attributes: ['data', 'regionId'],
    include: [
      {
        model: db.SessionReportPilot,
        as: 'sessionReports',
        attributes: [],
        where: { id: sessionReportId },
        required: true,
      },
    ],
  });

  const regionId = event?.regionId;
  const additionalRegions = event?.data?.additionalRegions;
  const states = normalizeStates(event?.data?.additionalStates);

  const whereRegions = [regionId, ...(additionalRegions || [])];

  if (states && states.length > 0) {
    where[Op.or] = [
      { regionId: { [Op.in]: whereRegions.map(Number) } },
      { '$grants.stateCode$': states },
    ];
  } else {
    where.regionId = { [Op.in]: whereRegions.map(Number) };
  }

  return db.Recipient.findAll({
    attributes: ['id', 'name'],
    order: ['name'],
    include: [
      {
        where,
        model: db.Grant,
        as: 'grants',
        attributes: ['id', 'name', 'number', 'regionId', 'stateCode'],
        include: [
          {
            model: db.Recipient,
            as: 'recipient',
            attributes: ['id', 'name'],
          },
          {
            model: db.Program,
            as: 'programs',
            attributes: ['programType'],
          },
        ],
      },
    ],
  });
}

function removeRegionFilters(filters: Record<string, unknown>): Record<string, unknown> {
  return Object.keys(filters || {}).reduce((acc, key) => {
    if (key === 'region.in' || key === 'region.in[]' || key === 'region.nin') {
      return acc;
    }

    return {
      ...acc,
      [key]: filters[key],
    };
  }, {});
}

export function recipientGrantFilter(grantIds: number[]) {
  return sequelize.literal(`EXISTS (
    SELECT 1
    FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof("SessionReportPilot"."data"->'recipients') = 'array'
           THEN "SessionReportPilot"."data"->'recipients'
           ELSE '[]'::jsonb END
    ) elem
    WHERE CASE WHEN elem->>'value' ~ '^[0-9]+$'
               THEN (elem->>'value')::integer END IN (${grantIds.join(', ')})
  )`);
}

// Legacy underscore keys still sent by default sort configs and saved localStorage state
const sessionReportSortByAliases: Record<string, string> = {
  Session_name: 'sessionName',
  Session_start_date: 'startDate',
  Session_end_date: 'endDate',
  Event_ID: 'eventId',
  Event_title: 'eventName',
  Supporting_goals: 'supportingGoals',
  Topics: 'topics',
};

function sessionReportOrderClause(sortBy: string, sortDir: string) {
  const resolvedSortBy = sessionReportSortByAliases[sortBy] || sortBy;

  // Define allowed sort columns with their actual database paths
  const sortMap: SessionReportSortSortMap = {
    id: ['id'],
    sessionName: [sequelize.literal('("SessionReportPilot".data->>\'sessionName\')::text')],
    startDate: [sequelize.literal('"SessionReportPilot"."startDate"')],
    endDate: [sequelize.literal('"SessionReportPilot"."endDate"')],
    eventId: ['event', 'eventId'],
    eventName: ['event', sequelize.literal("data->>'eventName'::text")],
    supportingGoals: [
      sequelize.literal(
        '(SELECT MIN(gt.standard) FROM "SessionReportPilotGoalTemplates" srpgt JOIN "GoalTemplates" gt ON srpgt."goalTemplateId" = gt.id WHERE srpgt."sessionReportPilotId" = "SessionReportPilot".id)'
      ),
    ],
    topics: [sequelize.literal('("SessionReportPilot".data->\'objectiveTopics\'->>0)::text')],
  };

  if (!sortMap[resolvedSortBy]) {
    auditLogger.warn(
      `sessionReportOrderClause: unknown sortBy ${JSON.stringify(sortBy)}, falling back to id`
    );
  }

  const sortEntry = sortMap[resolvedSortBy] || sortMap.id;

  if (sortEntry === sortMap.id) {
    return [[...sortEntry, sortDir]];
  }

  // Every session under an event shares that event's eventId, and dates, topics and goals tie
  // just as freely. A single-column ORDER BY leaves Postgres free to order tied rows differently
  // between the LIMIT/OFFSET queries backing each page, so one session can land on two pages
  // while another never shows at all. The primary key pins the order.
  return [
    [...sortEntry, sortDir],
    [sequelize.literal('"SessionReportPilot"."id"'), sortDir],
  ];
}

const sessionReportAttributes = [
  'id',
  [sequelize.literal('"event"."eventId"'), 'eventId'],
  [sequelize.literal('"event"."data"->>\'eventName\''), 'eventName'],
  [sequelize.literal('"SessionReportPilot"."data"->>\'sessionName\''), 'sessionName'],
  'startDate',
  'endDate',
  [sequelize.literal('"SessionReportPilot"."data"->\'objectiveTopics\''), 'objectiveTopics'],
  [sequelize.literal('"SessionReportPilot"."data"->\'recipients\''), 'recipients'],
  [sequelize.literal('"SessionReportPilot"."data"->\'participants\''), 'participants'],
  [sequelize.literal('"SessionReportPilot"."data"->\'duration\''), 'duration'],
  [sequelize.literal('"SessionReportPilot"."data"->>\'deliveryMethod\''), 'deliveryMethod'],
  [sequelize.literal('"SessionReportPilot"."data"->>\'otherTrainers\''), 'otherTrainers'],
  // Selected raw so participantCount can be derived with getActivityReportParticipantCount,
  // the same helper the dashboards and overview widget use. Casting these to ::integer in SQL
  // fails on the empty strings the session form writes into the fields that don't apply to the
  // selected delivery method.
  [
    sequelize.literal('"SessionReportPilot"."data"->>\'numberOfParticipants\''),
    'numberOfParticipants',
  ],
  [
    sequelize.literal('"SessionReportPilot"."data"->>\'numberOfParticipantsInPerson\''),
    'numberOfParticipantsInPerson',
  ],
  [
    sequelize.literal('"SessionReportPilot"."data"->>\'numberOfParticipantsVirtually\''),
    'numberOfParticipantsVirtually',
  ],
];

/**
 * Shared implementation backing getSessionReports and getSessionReportsByRecipient.
 * `extraWhereClauses` allows callers (e.g. the recipient-scoped variant) to layer
 * additional restrictions onto both the ID-selection query and the final data query.
 */
async function fetchSessionReports(
  filterParams: Record<string, unknown>,
  {
    sortBy = 'id',
    sortDir = 'DESC',
    offset = 0,
    limit = 10 as number | 'all',
    extraWhereClauses = [] as unknown[],
    userId,
  }: {
    sortBy?: string;
    sortDir?: string;
    offset?: number;
    limit?: number | 'all';
    extraWhereClauses?: unknown[];
    userId?: number;
  }
): Promise<GetSessionReportsResponse> {
  const orderClause = sessionReportOrderClause(sortBy, sortDir);

  // Get scopes from filters
  const { trainingReport: trainingReportScopes, sessionReport: sessionReportScopes } =
    await filtersToScopes(filterParams, { userId });

  // Get events to pass into session query
  // (the scopes construction makes this necessary, sadly)
  const events = await EventReportPilot.findAll({
    attributes: ['id'],
    where: {
      [Op.and]: [
        ...trainingReportScopes,
        {
          data: {
            status: {
              [Op.in]: [TRAINING_REPORT_STATUSES.COMPLETE, TRAINING_REPORT_STATUSES.IN_PROGRESS],
            },
          },
        },
      ],
    },
  });

  const baseWhere = {
    eventId: events.map(({ id }) => id),
    data: {
      status: TRAINING_REPORT_STATUSES.COMPLETE,
    },
  };

  // First get the IDs of sessions for this page (without the goalTemplates join
  // which inflates row counts and breaks LIMIT/OFFSET)
  const idQuery = {
    attributes: ['id'],
    where: {
      [Op.and]: [baseWhere, ...sessionReportScopes, ...extraWhereClauses],
    },
    include: [
      {
        model: EventReportPilot,
        as: 'event',
        attributes: [],
        required: true,
      },
    ],
    order: orderClause,
    subQuery: false,
    offset,
  } as Record<string, unknown>;

  if (limit !== 'all') {
    idQuery.limit = limit;
  }

  const { count, rows: idRows } = await SessionReportPilot.findAndCountAll(idQuery);
  const sessionIds = idRows.map((r: Model) => r.get('id'));

  // Now fetch full data for just those IDs (with goalTemplates)
  const result = await SessionReportPilot.findAll({
    attributes: sessionReportAttributes,
    where: {
      [Op.and]: [{ id: sessionIds }, ...sessionReportScopes, ...extraWhereClauses],
    },
    include: [
      {
        model: EventReportPilot,
        as: 'event',
        attributes: [],
        required: true,
      },
      {
        model: db.GoalTemplate,
        as: 'goalTemplates',
        attributes: ['standard'],
        through: { attributes: [] },
        required: false,
      },
      {
        ...userInclude('trainers'),
        through: { attributes: [] },
        required: false,
      },
    ],
    order: orderClause,
    subQuery: false,
  });

  // Transform rows to plain objects with goalTemplates included
  const rows = result.map((row: Model) => {
    const plain = row.get({ plain: true });
    const otherTrainers = typeof plain.otherTrainers === 'string' ? plain.otherTrainers.trim() : '';
    return {
      id: plain.id,
      eventId: plain.eventId,
      eventName: plain.eventName,
      sessionName: plain.sessionName,
      startDate: plain.startDate,
      endDate: plain.endDate,
      objectiveTopics: plain.objectiveTopics,
      goalTemplates: plain.goalTemplates || [],
      duration: plain.duration,
      recipients: plain.recipients,
      participants: plain.participants,
      participantCount: getActivityReportParticipantCount(plain),
      deliveryMethod: plain.deliveryMethod,
      trainers: [
        ...(plain.trainers || []),
        ...(otherTrainers ? [{ fullName: otherTrainers }] : []),
      ],
    };
  });

  return {
    count,
    rows,
  };
}

/**
 * Get training reports (sessions) with pagination, sorting, and filtering
 * @param params Query parameters including pagination, sorting, filtering, and format
 * @returns JSON object with count and rows
 */
export async function getSessionReports(
  params: GetSessionReportsParams
): Promise<GetSessionReportsResponse> {
  const {
    sortBy = 'id',
    sortDir = 'DESC',
    offset = 0,
    limit = 10,
    userId,
    ...filterParams
  } = params;

  return fetchSessionReports(filterParams, { sortBy, sortDir, offset, limit, userId });
}

/**
 * Variant of getSessionReports that filters rows to sessions listing grants
 * from a specific recipient, and ignores any region restrictions.
 */
export async function getSessionReportsByRecipient(
  params: GetSessionReportsForRecipientParams
): Promise<GetSessionReportsResponse> {
  const {
    recipientId,
    sortBy = 'id',
    sortDir = 'DESC',
    offset = 0,
    limit = 10,
    userId,
    ...filterParams
  } = params;

  const parsedRecipientId = Number(recipientId);
  if (!Number.isInteger(parsedRecipientId) || parsedRecipientId <= 0) {
    throw new Error('recipientId must be a positive integer');
  }

  const grants = (await Grant.findAll({
    attributes: ['id'],
    where: { recipientId: parsedRecipientId },
    raw: true,
  })) as { id: number }[];

  // Validate grant ids independently before interpolation into SQL literal.
  const grantIds = [...new Set(grants.map((g) => Number(g.id)))].filter(
    (id) => Number.isInteger(id) && id > 0
  );

  if (grantIds.length === 0) {
    return {
      count: 0,
      rows: [],
    };
  }

  // Explicitly ignore all region filters/restrictions for recipient-based query.
  const regionlessFilterParams = removeRegionFilters(filterParams as Record<string, unknown>);

  return fetchSessionReports(regionlessFilterParams, {
    sortBy,
    sortDir,
    offset,
    limit,
    userId,
    extraWhereClauses: [recipientGrantFilter(grantIds)],
  });
}
