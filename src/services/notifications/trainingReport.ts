import moment from 'moment';
import { Op } from 'sequelize';
import { NOTIFICATION_TYPES } from '../../constants';
import runInSavepoint from '../../lib/runInSavepoint';
import db from '../../models';
import Users from '../../policies/user';
import { getAddedUserIds, getNewPocIds, getSessionNeedsActionPocIds } from '../eventFlow';
import { getEventDetailsReminders, getSessionDetailsReminders } from '../trainingReportReminders';
import type { NotificationMetadata, NotificationType } from '../types/notifications';
import {
  archiveNotificationsByEntityAndType,
  archiveNotificationsByUserEntityAndType,
  createNotification,
} from './index';

const ACTIONABLE_NOTIFICATIONS_FLAG = 'actionable_notifications';

/**
 * Creates the "added as a Regional point of contact" in-app notification (TR-1a) for each
 * newly added POC on a Training Report. Only applies to Regional PD events with National
 * Centers. The event owner and POCs who were already on the report are skipped, as are users
 * without the `actionable_notifications` feature flag. The user's in-app setting is applied
 * by `createNotification`.
 * @param event The saved Training Report (EventReportPilot).
 * @param previousPocIds The POC user ids before the save.
 * @param currentPocIds The POC user ids after the save.
 * @returns {Promise<void>} Resolves once notifications are created.
 */
export async function createNotificationForNewPocs(
  event: { id: number; eventId: string; ownerId: number; data: { eventOrganizer?: string } },
  previousPocIds: number[] | null | undefined,
  currentPocIds: number[] | null | undefined
): Promise<void> {
  const newPocIds = getNewPocIds(event, previousPocIds, currentPocIds);

  if (!newPocIds.length) {
    return;
  }

  const users = await db.User.findAll({
    where: { id: newPocIds },
    attributes: ['id', 'flags'],
    include: [{ model: db.Permission, as: 'permissions' }],
  });

  const recipients = users.filter((user) =>
    new Users(user).canSeeBehindFeatureFlag(ACTIONABLE_NOTIFICATIONS_FLAG)
  );

  // one savepoint per recipient so a failure only skips that recipient; run sequentially
  // because concurrent savepoints on the same transaction connection would interleave
  for (const user of recipients) {
    await runInSavepoint(
      () =>
        createNotification(user.id, event.id, NOTIFICATION_TYPES.TRAINING_REPORT_POC_ADDED, {
          metadata: {
            displayId: event.eventId,
            id: event.id,
          },
          // a removed and re-added POC gets a new notification once they archived the old one
          skipExisting: 'archived',
        }),
      `Error creating POC added notification for user ${user.id} on event ${event.id}:`
    );
  }
}

/**
 * Creates the "added as a Collaborator" in-app notification (TR-2a) for each newly added Event
 * Collaborator on a Training Report, naming the Event Creator (owner). The owner and
 * collaborators who were already on the report are skipped, as are users without the
 * `actionable_notifications` feature flag. The user's in-app setting is applied by
 * `createNotification`.
 * @param event The saved Training Report (EventReportPilot).
 * @param previousCollaboratorIds The collaborator user ids before the save.
 * @param currentCollaboratorIds The collaborator user ids after the save.
 * @returns {Promise<void>} Resolves once notifications are created.
 */
export async function createNotificationForNewCollaborators(
  event: { id: number; eventId: string; ownerId: number },
  previousCollaboratorIds: number[] | null | undefined,
  currentCollaboratorIds: number[] | null | undefined
): Promise<void> {
  const newCollaboratorIds = getAddedUserIds(
    event.ownerId,
    previousCollaboratorIds,
    currentCollaboratorIds
  );

  if (!newCollaboratorIds.length) {
    return;
  }

  const [users, owner] = await Promise.all([
    db.User.findAll({
      where: { id: newCollaboratorIds },
      attributes: ['id', 'flags'],
      include: [{ model: db.Permission, as: 'permissions' }],
    }),
    db.User.findOne({ where: { id: event.ownerId }, attributes: ['name'] }),
  ]);

  const recipients = users.filter((user) =>
    new Users(user).canSeeBehindFeatureFlag(ACTIONABLE_NOTIFICATIONS_FLAG)
  );

  // one savepoint per recipient so a failure only skips that recipient; run sequentially
  // because concurrent savepoints on the same transaction connection would interleave
  for (const user of recipients) {
    await runInSavepoint(
      () =>
        createNotification(
          user.id,
          event.id,
          NOTIFICATION_TYPES.TRAINING_REPORT_COLLABORATOR_ADDED,
          {
            metadata: {
              author: owner?.name,
              displayId: event.eventId,
              id: event.id,
            },
            // a removed and re-added collaborator gets a new notification once they archived the old one
            skipExisting: 'archived',
          }
        ),
      `Error creating collaborator added notification for user ${user.id} on event ${event.id}:`
    );
  }
}

/**
 * Creates the "Training Report available" in-app notification (TR-28a) for the Event Creator
 * (owner) of a newly imported Training Report. Skipped when the owner lacks the
 * `actionable_notifications` feature flag. The user's in-app setting is applied by
 * `createNotification`.
 * @param event The imported Training Report (EventReportPilot).
 * @returns {Promise<void>} Resolves once the notification is created.
 */
export async function createEventImportedNotification(event: {
  id: number;
  eventId: string;
  ownerId: number;
}): Promise<void> {
  const owner = await db.User.findOne({
    where: { id: event.ownerId },
    attributes: ['id', 'flags'],
    include: [{ model: db.Permission, as: 'permissions' }],
  });

  if (!owner || !new Users(owner).canSeeBehindFeatureFlag(ACTIONABLE_NOTIFICATIONS_FLAG)) {
    return;
  }

  await createNotification(owner.id, event.id, NOTIFICATION_TYPES.TRAINING_REPORT_EVENT_IMPORTED, {
    metadata: {
      displayId: event.eventId,
      id: event.id,
    },
    skipExisting: 'archived',
  });
}

/**
 * Archives the in-app notifications that ask for an event's details: "Training Report available"
 * (TR-28a) and the reminders (TR-7a, TR-29a). Called when the event details are submitted, and
 * when the event is suspended, completed or deleted.
 * Archiving points the link at the Training Report; pass `removeLink` when the Training Report
 * itself is being deleted.
 * @param eventId The Training Report (EventReportPilot) id.
 * @param options.removeLink Clear the link instead of pointing it at the Training Report.
 * @returns {Promise<void>} Resolves once archiving is complete.
 */
export async function archiveEventDetailsNotifications(
  eventId: number,
  { removeLink = false }: { removeLink?: boolean } = {}
): Promise<void> {
  const types = [
    NOTIFICATION_TYPES.TRAINING_REPORT_EVENT_IMPORTED,
    NOTIFICATION_TYPES.TRAINING_REPORT_EVENT_INFO_MISSING,
  ];
  await archiveNotificationsByEntityAndType(eventId, types);

  if (removeLink) {
    await db.Notification.update({ link: null }, { where: { entityId: eventId, type: types } });
  }
}

/**
 * Creates the "session submitted for approval" in-app notification (TR-3c) for each Event
 * Collaborator on a Training Report. The event owner is skipped, as are users without the
 * `actionable_notifications` feature flag. The user's in-app setting is applied by
 * `createNotification`. Callers are responsible for only invoking this on a first submission;
 * resubmissions are covered by TR-5c.
 * @param event The Training Report (EventReportPilot) the session belongs to.
 * @param session The submitted session.
 * @returns {Promise<void>} Resolves once notifications are created.
 */
export async function createNotificationForSessionSubmittedCollaborators(
  event: { eventId: string; ownerId: number; collaboratorIds: number[] | null | undefined },
  session: { id: number; data: { sessionName?: string } }
): Promise<void> {
  const collaboratorIds = [...new Set(event.collaboratorIds ?? [])].filter(
    (collaboratorId) => collaboratorId !== event.ownerId
  );

  if (!collaboratorIds.length) {
    return;
  }

  const users = await db.User.findAll({
    where: { id: collaboratorIds },
    attributes: ['id', 'flags'],
    include: [{ model: db.Permission, as: 'permissions' }],
  });

  const recipients = users.filter((user) =>
    new Users(user).canSeeBehindFeatureFlag(ACTIONABLE_NOTIFICATIONS_FLAG)
  );

  await Promise.all(
    recipients.map((user) =>
      createNotification(
        user.id,
        session.id,
        NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_SUBMITTED_COLLABORATOR,
        {
          metadata: {
            sessionName: session.data?.sessionName,
            displayId: event.eventId,
            id: session.id,
          },
        }
      )
    )
  );
}

/**
 * Creates the "approver requested changes to a session" in-app notification (TR-4a) for the
 * Event Creator (owner) of a Training Report. Skipped when the owner lacks the
 * `actionable_notifications` feature flag. The user's in-app setting is applied by
 * `createNotification`. An archived notification from an earlier round of changes does not
 * block a new one.
 * @param event The Training Report (EventReportPilot) the session belongs to.
 * @param session The session that changes were requested on.
 * @returns {Promise<void>} Resolves once the notification is created.
 */
export async function createSessionNeedsActionNotification(
  event: { eventId: string; ownerId: number },
  session: { id: number; approverId: number | null | undefined; data: { sessionName?: string } }
): Promise<void> {
  const [owner, approver] = await Promise.all([
    db.User.findOne({
      where: { id: event.ownerId },
      attributes: ['id', 'flags'],
      include: [{ model: db.Permission, as: 'permissions' }],
    }),
    session.approverId
      ? db.User.findOne({ where: { id: session.approverId }, attributes: ['name', 'fullName'] })
      : null,
  ]);

  if (!owner || !new Users(owner).canSeeBehindFeatureFlag(ACTIONABLE_NOTIFICATIONS_FLAG)) {
    return;
  }

  await createNotification(
    owner.id,
    session.id,
    NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_NEEDS_ACTION,
    {
      metadata: {
        approver: approver?.fullName || approver?.name,
        sessionName: session.data?.sessionName,
        displayId: event.eventId,
        id: session.id,
      },
      skipExisting: 'archived',
    }
  );
}

/**
 * Creates the "approver requested changes to a session" in-app notification (TR-4c) for each
 * Event Collaborator on a Training Report. The event owner is skipped (they get TR-4a), as are
 * users without the `actionable_notifications` feature flag. The user's in-app setting is
 * applied by `createNotification`. They are archived on resubmission along with TR-4a, so an
 * archived notification from an earlier round of changes does not block a new one.
 * @param event The Training Report (EventReportPilot) the session belongs to.
 * @param session The session that changes were requested on.
 * @returns {Promise<void>} Resolves once notifications are created.
 */
export async function createSessionNeedsActionNotificationForCollaborators(
  event: { eventId: string; ownerId: number; collaboratorIds: number[] | null | undefined },
  session: { id: number; approverId: number | null | undefined; data: { sessionName?: string } }
): Promise<void> {
  const collaboratorIds = [...new Set(event.collaboratorIds ?? [])].filter(
    (collaboratorId) => collaboratorId !== event.ownerId
  );

  if (!collaboratorIds.length) {
    return;
  }

  const [users, approver] = await Promise.all([
    db.User.findAll({
      where: { id: collaboratorIds },
      attributes: ['id', 'flags'],
      include: [{ model: db.Permission, as: 'permissions' }],
    }),
    session.approverId
      ? db.User.findOne({ where: { id: session.approverId }, attributes: ['name', 'fullName'] })
      : null,
  ]);

  const recipients = users.filter((user) =>
    new Users(user).canSeeBehindFeatureFlag(ACTIONABLE_NOTIFICATIONS_FLAG)
  );

  await Promise.all(
    recipients.map((user) =>
      createNotification(
        user.id,
        session.id,
        NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_NEEDS_ACTION_COLLABORATOR,
        {
          metadata: {
            approver: approver?.fullName || approver?.name,
            sessionName: session.data?.sessionName,
            displayId: event.eventId,
            id: session.id,
          },
          skipExisting: 'archived',
        }
      )
    )
  );
}

/**
 * Creates the "approver requested changes to a session" in-app notification (TR-4e) for each
 * Regional point of contact on a Training Report, since they select the approver. Only Regional
 * PD events with National Centers have POCs (see `getSessionNeedsActionPocIds`). The event
 * owner and collaborators are skipped (they get TR-4a and TR-4c), as are users without the
 * `actionable_notifications` feature flag. The user's in-app setting is applied by
 * `createNotification`. They are archived on resubmission along with TR-4a, so an archived
 * notification from an earlier round of changes does not block a new one.
 * @param event The Training Report (EventReportPilot) the session belongs to.
 * @param session The session that changes were requested on.
 * @returns {Promise<void>} Resolves once notifications are created.
 */
export async function createSessionNeedsActionNotificationForPocs(
  event: {
    eventId: string;
    ownerId: number;
    pocIds: number[] | null | undefined;
    collaboratorIds: number[] | null | undefined;
    data?: { eventOrganizer?: string } | null;
  },
  session: { id: number; approverId: number | null | undefined; data: { sessionName?: string } }
): Promise<void> {
  const pocIds = getSessionNeedsActionPocIds(event);

  if (!pocIds.length) {
    return;
  }

  const [users, approver] = await Promise.all([
    db.User.findAll({
      where: { id: pocIds },
      attributes: ['id', 'flags'],
      include: [{ model: db.Permission, as: 'permissions' }],
    }),
    session.approverId
      ? db.User.findOne({ where: { id: session.approverId }, attributes: ['name', 'fullName'] })
      : null,
  ]);

  const recipients = users.filter((user) =>
    new Users(user).canSeeBehindFeatureFlag(ACTIONABLE_NOTIFICATIONS_FLAG)
  );

  await Promise.all(
    recipients.map((user) =>
      createNotification(
        user.id,
        session.id,
        NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_NEEDS_ACTION_POC,
        {
          metadata: {
            approver: approver?.fullName || approver?.name,
            sessionName: session.data?.sessionName,
            displayId: event.eventId,
            id: session.id,
          },
          skipExisting: 'archived',
        }
      )
    )
  );
}

const NEEDS_ACTION_TYPES = [
  NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_NEEDS_ACTION,
  NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_NEEDS_ACTION_COLLABORATOR,
  NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_NEEDS_ACTION_POC,
];

/**
 * Archives a session's in-app notifications of the given types. Archiving points the link at
 * the Training Report; pass `removeLink` when the Training Report itself is being deleted.
 */
async function archiveSessionNotifications(
  sessionId: number,
  types: (typeof NOTIFICATION_TYPES)[keyof typeof NOTIFICATION_TYPES][],
  removeLink: boolean
): Promise<void> {
  await archiveNotificationsByEntityAndType(sessionId, types);

  if (removeLink) {
    await db.Notification.update(
      { link: null },
      {
        where: {
          entityId: sessionId,
          type: types,
        },
      }
    );
  }
}

/**
 * Archives the "approver requested changes to a session" in-app notifications (TR-4a for the
 * Event Creator, TR-4c for Event Collaborators, TR-4e for Regional points of contact) for a
 * session. Called when the session is resubmitted or deleted.
 * @param sessionId The session whose needs action notifications to archive.
 * @param options.removeLink Clear the link instead of pointing it at the Training Report.
 * @returns {Promise<void>} Resolves once archiving is complete.
 */
export async function archiveSessionNeedsActionNotifications(
  sessionId: number,
  { removeLink = false }: { removeLink?: boolean } = {}
): Promise<void> {
  await archiveSessionNotifications(sessionId, NEEDS_ACTION_TYPES, removeLink);
}

/**
 * Creates the "session submitted for approval" in-app notification (TR-3a) for the Session
 * Approver. Skipped when there is no approver or they lack the `actionable_notifications`
 * feature flag. The user's in-app setting is applied by `createNotification`. Callers are
 * responsible for only invoking this on a first submission; resubmissions are covered by TR-5a.
 * @param event The Training Report (EventReportPilot) the session belongs to.
 * @param session The submitted session.
 * @returns {Promise<void>} Resolves once the notification is created.
 */
export async function createSessionSubmittedNotification(
  event: { eventId: string },
  session: { id: number; approverId: number | null | undefined; data: { sessionName?: string } }
): Promise<void> {
  if (!session.approverId) {
    return;
  }

  const approver = await db.User.findOne({
    where: { id: session.approverId },
    attributes: ['id', 'flags'],
    include: [{ model: db.Permission, as: 'permissions' }],
  });

  if (!approver || !new Users(approver).canSeeBehindFeatureFlag(ACTIONABLE_NOTIFICATIONS_FLAG)) {
    return;
  }

  await createNotification(
    approver.id,
    session.id,
    NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_SUBMITTED,
    {
      metadata: {
        sessionName: session.data?.sessionName,
        displayId: event.eventId,
        id: session.id,
      },
      skipExisting: 'archived',
    }
  );
}

/**
 * Archives the "session submitted for approval" in-app notification (TR-3a) for a session.
 * Called when the approver approves the session or requests changes, and when it is deleted.
 * @param sessionId The session whose submitted notifications to archive.
 * @param options.removeLink Clear the link instead of pointing it at the Training Report.
 * @returns {Promise<void>} Resolves once archiving is complete.
 */
export async function archiveSessionSubmittedNotifications(
  sessionId: number,
  { removeLink = false }: { removeLink?: boolean } = {}
): Promise<void> {
  await archiveSessionNotifications(
    sessionId,
    [NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_SUBMITTED],
    removeLink
  );
}

/**
 * Creates one reminder notification per person, replacing the reminder from the previous cycle so
 * each one shows as new. Skipped when the person already got this reminder today, so running the
 * job twice doesn't repeat it, and for users without the `actionable_notifications` feature flag.
 * The user's in-app setting is applied by `createNotification`.
 * @param type The reminder's notification type.
 * @param reminders Who to remind, and about what.
 * @param getCurrentReminders Looks up who is still due a reminder about the entity, and locks it.
 */
async function createReminderNotifications(
  type: NotificationType,
  reminders: { userId: number; entityId: number; metadata: NotificationMetadata }[],
  getCurrentReminders: (entityId: number) => Promise<{ userId: number }[]>
): Promise<void> {
  if (!reminders.length) {
    return;
  }

  const users = await db.User.findAll({
    where: { id: [...new Set(reminders.map(({ userId }) => userId))] },
    attributes: ['id', 'flags'],
    include: [{ model: db.Permission, as: 'permissions' }],
  });
  const recipientIds = new Set(
    users
      .filter((user) => new Users(user).canSeeBehindFeatureFlag(ACTIONABLE_NOTIFICATIONS_FLAG))
      .map((user) => user.id)
  );

  // one transaction per reminder so a failure only skips that reminder, and leaves the previous
  // one in place. Someone who has since turned these off gets no replacement, but the previous
  // one is still archived, since they can't dismiss it.
  for (const { userId, entityId, metadata } of reminders) {
    if (recipientIds.has(userId)) {
      await runInSavepoint(async () => {
        // the details may have been submitted since the job started, and nothing would archive a
        // reminder created after that
        const stillDue = await getCurrentReminders(entityId);
        if (!stillDue.some((reminder) => reminder.userId === userId)) {
          return;
        }

        const createdToday = await db.Notification.count({
          where: {
            userId,
            entityId,
            type,
            createdAt: { [Op.gte]: moment().startOf('day').toDate() },
          },
        });
        if (createdToday) {
          return;
        }

        await archiveNotificationsByUserEntityAndType(entityId, userId, type);
        await createNotification(userId, entityId, type, { metadata, skipExisting: 'archived' });
      }, `Error creating ${type} reminder for user ${userId} on entity ${entityId}:`);
    }
  }
}

/**
 * Archives the "submit session details" reminders (TR-9a, TR-10a, TR-11a) for a session.
 * Archiving points the link at the Training Report; pass `removeLink` when the Training Report
 * itself is being deleted.
 * @param sessionId The session (SessionReportPilot) id.
 * @param options.userIds Only archive these users' reminders, e.g. those whose part is submitted.
 * @param options.removeLink Clear the link instead of pointing it at the Training Report.
 */
export async function archiveSessionDetailsNotifications(
  sessionId: number,
  { userIds, removeLink = false }: { userIds?: number[]; removeLink?: boolean } = {}
): Promise<void> {
  const type = NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_INFO_MISSING;
  if (!userIds) {
    await archiveSessionNotifications(sessionId, [type], removeLink);
    return;
  }

  await Promise.all(
    userIds.map((userId) => archiveNotificationsByUserEntityAndType(sessionId, userId, type))
  );
}

/**
 * Creates today's in-app reminders. Called by the daily job. They can't be dismissed.
 * - "Submit event details" for Event Creators (TR-29a) and Event Collaborators (TR-7a), archived
 *   by `archiveEventDetailsNotifications`.
 * - "Submit session details" for Event Creators (TR-9a), Event Collaborators (TR-10a) and
 *   Regional points of contact (TR-11a), archived by `archiveSessionDetailsNotifications`.
 */
export async function createTrainingReportReminderNotifications(): Promise<void> {
  const today = moment();
  const [eventReminders, sessionReminders] = await Promise.all([
    getEventDetailsReminders(today),
    getSessionDetailsReminders(today),
  ]);
  await createReminderNotifications(
    NOTIFICATION_TYPES.TRAINING_REPORT_EVENT_INFO_MISSING,
    eventReminders.map(({ userId, event }) => ({
      userId,
      entityId: event.id,
      metadata: { id: event.id, displayId: event.displayId, eventName: event.eventName },
    })),
    (eventId) => getEventDetailsReminders(today, eventId)
  );
  await createReminderNotifications(
    NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_INFO_MISSING,
    sessionReminders.flatMap(({ userId, event, session }) =>
      session
        ? [
            {
              userId,
              entityId: session.id,
              metadata: {
                id: session.id,
                displayId: event.displayId,
                sessionName: session.sessionName,
              },
            },
          ]
        : []
    ),
    (sessionId) => getSessionDetailsReminders(today, sessionId)
  );
}
