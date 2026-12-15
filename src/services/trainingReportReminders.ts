import { TRAINING_REPORT_STATUSES } from '@ttahub/common';
import moment from 'moment';
import { Op, Transaction } from 'sequelize';
import { parseStoredDate } from '../lib/utils';
import db from '../models';
import {
  isNationalCenterFacilitator,
  isSessionSubmitted,
  REGIONAL_PD_WITH_NATIONAL_CENTERS,
} from './eventFlow';
import type { EventShape, SessionShape } from './types/event';

const { EventReportPilot, SessionReportPilot } = db;

const FIRST_REMINDER_DAY = 20;
const PAST_DUE_DAY = 40;
const REPEAT_EVERY_DAYS = 10;
const MONDAY = 1;

type ReminderRole = 'creator' | 'collaborator' | 'poc';

export type TrainingReportReminder = {
  userId: number;
  role: ReminderRole;
  isPastDue: boolean;
  event: { id: number; displayId: string; eventName?: string };
  session?: { id: number; sessionName?: string };
};

type ReminderEvent = {
  id: number;
  eventId: string;
  ownerId: number;
  collaboratorIds: number[] | null;
  data: { eventName?: string; startDate?: string; eventSubmitted?: boolean };
};

type SessionReminderEvent = {
  ownerId: number;
  collaboratorIds?: number[] | null;
  pocIds?: number[] | null;
  data?: { eventOrganizer?: string } | null;
};

type ReminderSession = {
  approverId?: number | null;
  data?: {
    status?: string;
    facilitation?: string;
    ownerComplete?: boolean;
    collabComplete?: boolean;
    pocComplete?: boolean;
  } | null;
};

/**
 * The reminder day due on this run: day 20 after the start date, day 40, then every 10 days.
 * The daily job only runs on weekdays, so Monday's run also covers Saturday and Sunday.
 * @param startDate The event or session start date.
 * @param today The day of the run.
 * @returns The day number, or null when no reminder is due.
 */
export const getReminderDay = (
  startDate: string | Date | null | undefined,
  today: moment.Moment = moment()
): number | null => {
  const start = parseStoredDate(startDate);
  if (!start.isValid()) {
    return null;
  }

  const daysSinceStart = today.clone().startOf('day').diff(start.startOf('day'), 'days');
  const daysCovered = today.isoWeekday() === MONDAY ? [0, 1, 2] : [0];

  return (
    daysCovered
      .map((daysAgo) => daysSinceStart - daysAgo)
      .find(
        (day) =>
          day === FIRST_REMINDER_DAY || (day >= PAST_DUE_DAY && day % REPEAT_EVERY_DAYS === 0)
      ) ?? null
  );
};

/** Matches Training Reports that are not complete or suspended, which get no reminders. */
const activeEvents = {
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
};

/**
 * Who to remind today that event details have not been submitted: the Event Creator (TR-29, then
 * TR-30 once past due) and each Event Collaborator (TR-7, then TR-8). Based on who is on the
 * report now, so people who were removed are not reminded. These count from the event's start
 * date, unlike the alerts table (`getTrainingReportAlerts`), which waits for its end date.
 * @param today The day of the run.
 * @param lockedEventId Only check this event, and lock it for the caller's transaction. It waits
 *   for a save in progress (`updateEvent` takes the same lock), so the answer is up to date and
 *   stays true until the caller commits.
 */
export async function getEventDetailsReminders(
  today: moment.Moment = moment(),
  lockedEventId?: number
): Promise<TrainingReportReminder[]> {
  const events: ReminderEvent[] = await EventReportPilot.findAll({
    attributes: ['id', 'eventId', 'ownerId', 'collaboratorIds', 'data'],
    where: lockedEventId ? { id: lockedEventId, ...activeEvents } : activeEvents,
    order: [['id', 'ASC']],
    raw: true,
    ...(lockedEventId ? { lock: Transaction.LOCK.NO_KEY_UPDATE } : {}),
  });

  return events.flatMap((event) => {
    const day = event.data.eventSubmitted ? null : getReminderDay(event.data.startDate, today);
    if (day === null) {
      return [];
    }

    const reminder = {
      isPastDue: day >= PAST_DUE_DAY,
      event: { id: event.id, displayId: event.eventId, eventName: event.data.eventName },
    };
    const collaboratorIds = [...new Set(event.collaboratorIds ?? [])].filter(
      (id) => id !== event.ownerId
    );

    return [
      { ...reminder, userId: event.ownerId, role: 'creator' as const },
      ...collaboratorIds.map((userId) => ({
        ...reminder,
        userId,
        role: 'collaborator' as const,
      })),
    ];
  });
}

/**
 * The roles that still have a part of the session form to submit. Mirrors who can fill in the
 * form, in `frontend/src/hooks/useSessionFormRoleAndPages.js`:
 * - Events without National Centers: the creator and collaborators share the whole form.
 * - Facilitated by a National Center: collaborators submit the session summary, and the creator
 *   the rest. A POC can submit the creator's part, but isn't reminded to.
 * - Facilitated by regional staff: POCs submit the whole form; nobody else can.
 * - No facilitation chosen (sessions from before it was required): everyone has a part.
 */
const getRolesWithPartToSubmit = (
  event: SessionReminderEvent,
  session: ReminderSession
): ReminderRole[] => {
  const { facilitation, ownerComplete, collabComplete, pocComplete } = session.data ?? {};
  const hasPocs = event.data?.eventOrganizer === REGIONAL_PD_WITH_NATIONAL_CENTERS;

  if (isNationalCenterFacilitator(event as EventShape, session as SessionShape)) {
    return [
      ...(ownerComplete || pocComplete ? [] : ['creator' as const]),
      ...(collabComplete ? [] : ['collaborator' as const]),
    ];
  }

  const onlyPocs = hasPocs && Boolean(facilitation);
  return [
    ...(onlyPocs || collabComplete ? [] : ['creator' as const, 'collaborator' as const]),
    ...(hasPocs && !pocComplete ? ['poc' as const] : []),
  ];
};

/**
 * The people whose own part of a session has not been submitted, each listed once even if they
 * have several roles on the Training Report. Empty once the session is submitted or complete.
 */
export const getSessionDetailsRecipients = (
  event: SessionReminderEvent,
  session: ReminderSession
): { userId: number; role: ReminderRole }[] => {
  if (
    session.data?.status === TRAINING_REPORT_STATUSES.COMPLETE ||
    isSessionSubmitted(event as EventShape, session as SessionShape)
  ) {
    return [];
  }

  const userIdsByRole: Record<ReminderRole, number[]> = {
    creator: [event.ownerId],
    collaborator: event.collaboratorIds ?? [],
    poc: event.pocIds ?? [],
  };
  const roleByUserId = new Map<number, ReminderRole>();
  getRolesWithPartToSubmit(event, session).forEach((role) => {
    userIdsByRole[role].forEach((userId) => {
      if (!roleByUserId.has(userId)) {
        roleByUserId.set(userId, role);
      }
    });
  });

  return [...roleByUserId].map(([userId, role]) => ({ userId, role }));
};

/**
 * Who to remind today that their part of a session has not been submitted: the Event Creator
 * (TR-9), Event Collaborators (TR-10) and Regional points of contact (TR-11). Counts from the
 * session's start date. Session reminders don't become past due.
 * @param today The day of the run.
 * @param lockedSessionId Only check this session, and lock it and its event for the caller's
 *   transaction, as in `getEventDetailsReminders`.
 */
export async function getSessionDetailsReminders(
  today: moment.Moment = moment(),
  lockedSessionId?: number
): Promise<TrainingReportReminder[]> {
  const sessions = await SessionReportPilot.findAll({
    attributes: ['id', 'approverId', 'startDate', 'data'],
    ...(lockedSessionId
      ? { where: { id: lockedSessionId }, lock: Transaction.LOCK.NO_KEY_UPDATE }
      : {}),
    include: [
      {
        model: EventReportPilot,
        as: 'event',
        attributes: ['id', 'eventId', 'ownerId', 'collaboratorIds', 'pocIds', 'data'],
        where: activeEvents,
        required: true,
      },
    ],
    order: [['id', 'ASC']],
  });

  return sessions.flatMap((session) => {
    const { event } = session;
    if (getReminderDay(session.startDate ?? session.data.startDate, today) === null) {
      return [];
    }

    return getSessionDetailsRecipients(event, session).map(({ userId, role }) => ({
      userId,
      role,
      isPastDue: false,
      event: { id: event.id, displayId: event.eventId, eventName: event.data.eventName },
      session: { id: session.id, sessionName: session.data.sessionName },
    }));
  });
}
