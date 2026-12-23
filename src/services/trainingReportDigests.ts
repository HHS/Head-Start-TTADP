import { REPORT_STATUSES, TRAINING_REPORT_STATUSES } from '@ttahub/common';
import { Op } from 'sequelize';
import db from '../models';
import { isSessionSubmitted, REGIONAL_PD_WITH_NATIONAL_CENTERS } from './eventFlow';
import type { EventShape, SessionShape } from './types/event';

const { EventReportPilot, SessionReportPilot, sequelize } = db;

export interface TrainingReportDigestRow {
  id: number;
  displayId: string;
  eventName: string | null;
}

export interface SessionDigestRow {
  id: number;
  /** The parent Training Report's display id, e.g. R01-TR-25-1234 */
  eventId: string;
  /** The session name, shown as the digest link text */
  displayId: string;
}

export interface MemberSessionDigestRow extends SessionDigestRow {
  /** Whether the digest's recipient is also the session's approver */
  isApprover: boolean;
}

// The event name is shown before each report number in the digest
const TRAINING_REPORT_DIGEST_ATTRIBUTES = [
  'id',
  ['eventId', 'displayId'],
  [sequelize.literal(`"EventReportPilot"."data"->>'eventName'`), 'eventName'],
];

/**
 * Validates a user id that is interpolated into a raw audit-log subquery.
 * @returns the id as an integer, or null when it is not one.
 */
const toUserId = (userId: number | string): number | null => {
  const id = Number(userId);
  return Number.isInteger(id) ? id : null;
};

/**
 * An array column from an audit row. Inserts store the array itself; updates store only the
 * changed columns, each JSON-encoded as a string. A missing column reads as an empty array.
 */
const auditArray = (rowData: 'old_row_data' | 'new_row_data', column: string) => `
  CASE jsonb_typeof(${rowData}->'${column}')
    WHEN 'array' THEN ${rowData}->'${column}'
    WHEN 'string' THEN (${rowData}->>'${column}')::jsonb
    ELSE '[]'::jsonb
  END`;

/**
 * Matches Training Reports where the user is the Event Creator, an Event Collaborator or a
 * Regional point of contact.
 * @param userId A validated integer user id.
 */
const whereEventMember = (userId: number) => ({
  [Op.or]: [
    { ownerId: userId },
    { collaboratorIds: { [Op.contains]: [userId] } },
    // only Regional PD events with National Centers have POCs (TR-4e/f)
    {
      pocIds: { [Op.contains]: [userId] },
      data: { eventOrganizer: REGIONAL_PD_WITH_NATIONAL_CENTERS },
    },
  ],
});

/**
 * Matches sessions submitted within the interval that the approver hasn't since approved or
 * requested changes on. Pair with `isSessionSubmitted` to drop sessions since reset.
 * @param date A trusted interval expression from `frequencyToInterval`.
 */
const whereSubmittedSince = (date: string) => ({
  submittedAt: { [Op.gt]: sequelize.literal(date) },
  [Op.or]: [
    { data: { status: null } },
    {
      data: {
        status: {
          [Op.notIn]: [TRAINING_REPORT_STATUSES.COMPLETE, REPORT_STATUSES.NEEDS_ACTION],
        },
      },
    },
  ],
});

/**
 * Event ids whose `column` (an integer array) gained `userId` within the interval, per the
 * EventReportPilots audit log. An insert has no old row, so a user on a new report counts.
 * @param column The integer array column, e.g. `pocIds`.
 * @param userId A validated integer user id.
 * @param date A trusted interval expression from `frequencyToInterval`, e.g. NOW() - INTERVAL '1 DAY'.
 */
const eventsWhereUserAddedSince = (
  column: 'pocIds' | 'collaboratorIds',
  userId: number,
  date: string
) =>
  sequelize.literal(`(
    SELECT data_id
    FROM "ZALEventReportPilots"
    WHERE dml_timestamp > ${date}
      AND ${auditArray('new_row_data', column)} @> '${userId}'::jsonb
      AND NOT ${auditArray('old_row_data', column)} @> '${userId}'::jsonb
  )`);

/**
 * Training Reports the user was added to as a Regional point of contact within the interval
 * (TR-19). Like TR-1a/b, only Regional PD events with National Centers count, the owner is
 * skipped, and the user must still be a POC.
 * @param userId The POC's user id.
 * @param date A trusted interval expression from `frequencyToInterval`.
 */
export async function trainingReportsWherePocByDate(
  userId: number | string,
  date: string
): Promise<TrainingReportDigestRow[]> {
  const id = toUserId(userId);
  if (id === null) {
    return [];
  }

  return EventReportPilot.findAll({
    attributes: TRAINING_REPORT_DIGEST_ATTRIBUTES,
    where: {
      pocIds: { [Op.contains]: [id] },
      ownerId: { [Op.ne]: id },
      data: { eventOrganizer: REGIONAL_PD_WITH_NATIONAL_CENTERS },
      id: { [Op.in]: eventsWhereUserAddedSince('pocIds', id, date) },
    },
    order: [['id', 'ASC']],
    raw: true,
  });
}

/**
 * Training Reports the user was added to as an Event Collaborator within the interval (TR-20).
 * The owner is skipped, and the user must still be a collaborator.
 * @param userId The collaborator's user id.
 * @param date A trusted interval expression from `frequencyToInterval`.
 */
export async function trainingReportsWhereCollaboratorByDate(
  userId: number | string,
  date: string
): Promise<TrainingReportDigestRow[]> {
  const id = toUserId(userId);
  if (id === null) {
    return [];
  }

  return EventReportPilot.findAll({
    attributes: TRAINING_REPORT_DIGEST_ATTRIBUTES,
    where: {
      collaboratorIds: { [Op.contains]: [id] },
      ownerId: { [Op.ne]: id },
      id: { [Op.in]: eventsWhereUserAddedSince('collaboratorIds', id, date) },
    },
    order: [['id', 'ASC']],
    raw: true,
  });
}

/**
 * Training Reports imported into the TTA Hub within the interval where the user is the Event
 * Creator (TR-28c). Suspended events are skipped, since the alert is archived on suspension, as
 * are completed events, since the digest links to the event summary form, which can't edit them.
 * @param userId The Event Creator's user id.
 * @param date A trusted interval expression from `frequencyToInterval`.
 */
export async function trainingReportsImportedByDate(
  userId: number | string,
  date: string
): Promise<TrainingReportDigestRow[]> {
  const id = toUserId(userId);
  if (id === null) {
    return [];
  }

  return EventReportPilot.findAll({
    attributes: TRAINING_REPORT_DIGEST_ATTRIBUTES,
    where: {
      ownerId: id,
      createdAt: { [Op.gt]: sequelize.literal(date) },
      [Op.or]: [
        { data: { status: null } },
        {
          data: {
            status: {
              [Op.notIn]: [TRAINING_REPORT_STATUSES.SUSPENDED, TRAINING_REPORT_STATUSES.COMPLETE],
            },
          },
        },
      ],
    },
    order: [['id', 'ASC']],
    raw: true,
  });
}

/**
 * Sessions submitted or resubmitted to the user for approval within the interval (TR-21).
 * Sessions the user has since approved or requested changes on are skipped, as are sessions
 * since reassigned to another approver or no longer submitted (e.g. reset by a facilitation
 * change), since `submittedAt` survives those.
 * @param userId The approver's user id.
 * @param date A trusted interval expression from `frequencyToInterval`.
 */
export async function trainingReportsWhereSessionSubmittedByDate(
  userId: number | string,
  date: string
): Promise<SessionDigestRow[]> {
  const id = toUserId(userId);
  if (id === null) {
    return [];
  }

  const sessions = await SessionReportPilot.findAll({
    attributes: ['id', 'eventId', 'approverId', 'data'],
    include: [{ model: EventReportPilot, as: 'event', attributes: ['eventId', 'data'] }],
    where: { approverId: id, ...whereSubmittedSince(date) },
    order: [['id', 'ASC']],
  });

  return sessions
    .map((session) => session.get({ plain: true }))
    .filter((session) => isSessionSubmitted(session.event as EventShape, session as SessionShape))
    .map((session) => ({
      id: session.id,
      eventId: session.event.eventId,
      displayId: session.data?.sessionName || `Session ${session.id}`,
    }));
}

/**
 * Sessions submitted or resubmitted for approval within the interval, on Training Reports where
 * the user is the Event Creator, an Event Collaborator or a Regional point of contact (TR-21b).
 * As in TR-21, sessions since approved, sent back for changes or reset are skipped.
 * @param userId The creator's, collaborator's or POC's user id.
 * @param date A trusted interval expression from `frequencyToInterval`.
 */
export async function trainingReportsWhereMemberSessionSubmittedByDate(
  userId: number | string,
  date: string
): Promise<MemberSessionDigestRow[]> {
  const id = toUserId(userId);
  if (id === null) {
    return [];
  }

  const sessions = await SessionReportPilot.findAll({
    attributes: ['id', 'eventId', 'approverId', 'data'],
    include: [
      {
        model: EventReportPilot,
        as: 'event',
        attributes: ['eventId', 'data'],
        required: true,
        where: whereEventMember(id),
      },
    ],
    where: whereSubmittedSince(date),
    order: [['id', 'ASC']],
  });

  return sessions
    .map((session) => session.get({ plain: true }))
    .filter((session) => isSessionSubmitted(session.event as EventShape, session as SessionShape))
    .map((session) => ({
      id: session.id,
      eventId: session.event.eventId,
      displayId: session.data?.sessionName || `Session ${session.id}`,
      isApprover: session.approverId === id,
    }));
}

/**
 * Sessions the approver requested changes on within the interval, on Training Reports where the
 * user is the Event Creator, an Event Collaborator or a Regional point of contact (TR-22).
 * Sessions since resubmitted, approved or reset no longer need action and are skipped, since
 * `needsActionAt` survives those.
 * @param userId The creator's, collaborator's or POC's user id.
 * @param date A trusted interval expression from `frequencyToInterval`.
 */
export async function trainingReportsWhereSessionNeedsActionByDate(
  userId: number | string,
  date: string
): Promise<SessionDigestRow[]> {
  const id = toUserId(userId);
  if (id === null) {
    return [];
  }

  const sessions = await SessionReportPilot.findAll({
    attributes: ['id', 'eventId', 'data'],
    include: [
      {
        model: EventReportPilot,
        as: 'event',
        attributes: ['eventId'],
        required: true,
        where: whereEventMember(id),
      },
    ],
    where: {
      needsActionAt: { [Op.gt]: sequelize.literal(date) },
      data: { status: REPORT_STATUSES.NEEDS_ACTION },
    },
    order: [['id', 'ASC']],
  });

  return sessions
    .map((session) => session.get({ plain: true }))
    .map((session) => ({
      id: session.id,
      eventId: session.event.eventId,
      displayId: session.data?.sessionName || `Session ${session.id}`,
    }));
}
