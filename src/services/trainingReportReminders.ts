import { TRAINING_REPORT_STATUSES } from '@ttahub/common';
import moment from 'moment';
import { Op, Transaction } from 'sequelize';
import { parseStoredDate } from '../lib/utils';
import db from '../models';

const { EventReportPilot } = db;

const FIRST_REMINDER_DAY = 20;
const PAST_DUE_DAY = 40;
const REPEAT_EVERY_DAYS = 10;
const MONDAY = 1;

export type TrainingReportReminder = {
  userId: number;
  role: 'creator' | 'collaborator';
  isPastDue: boolean;
  event: { id: number; displayId: string; eventName?: string };
};

type ReminderEvent = {
  id: number;
  eventId: string;
  ownerId: number;
  collaboratorIds: number[] | null;
  data: { eventName?: string; startDate?: string; eventSubmitted?: boolean };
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
