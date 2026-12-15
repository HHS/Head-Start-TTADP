import { NOTIFICATION_TYPES } from '../../constants';
import { auditLogger } from '../../logger';
import db from '../../models';
import { createUser } from '../../testUtils';
import { getEventDetailsReminders } from '../trainingReportReminders';
import {
  archiveEventDetailsNotifications,
  createTrainingReportReminderNotifications,
} from './trainingReport';

jest.mock('../trainingReportReminders', () => ({ getEventDetailsReminders: jest.fn() }));

const { Notification, NotificationUserState, User, UserSettings, UserSettingOverrides, sequelize } =
  db;

const EVENT_ID = 987_654;
const TYPE = NOTIFICATION_TYPES.TRAINING_REPORT_EVENT_INFO_MISSING;

describe('createTrainingReportReminderNotifications', () => {
  let creator;
  let collaborator;
  let withoutFlag;

  const remind = (...users: { id: number }[]) => {
    (getEventDetailsReminders as jest.Mock).mockResolvedValue(
      users.map(({ id }) => ({
        userId: id,
        role: 'creator',
        isPastDue: false,
        event: { id: EVENT_ID, displayId: 'R01-TR-1234', eventName: 'Health Webinar' },
      }))
    );
    return createTrainingReportReminderNotifications();
  };

  const findReminders = async () => {
    const reminders = await Notification.findAll({
      where: { entityId: EVENT_ID, type: TYPE },
      include: [{ model: NotificationUserState, as: 'userStates' }],
      order: [['id', 'ASC']],
    });
    return reminders.map((reminder) => ({
      userId: reminder.userId,
      link: reminder.link,
      archived: reminder.userStates.some(({ archivedAt }) => archivedAt !== null),
    }));
  };

  // makes the existing reminders look like they came from the previous cycle
  const ageReminders = () =>
    sequelize.query(
      `UPDATE "Notifications" SET "createdAt" = NOW() - INTERVAL '10 days' WHERE "entityId" = ${EVENT_ID}`
    );

  const clearReminders = async () => {
    const rows = await Notification.findAll({ where: { entityId: EVENT_ID, type: TYPE } });
    const ids = rows.map(({ id }) => id);
    await NotificationUserState.destroy({ where: { notificationId: ids } });
    await Notification.destroy({ where: { id: ids } });
  };

  beforeAll(async () => {
    const flags = ['actionable_notifications'];
    [creator, collaborator, withoutFlag] = await Promise.all([
      createUser({ flags }),
      createUser({ flags }),
      createUser({ flags: [] }),
    ]);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await clearReminders();
  });

  afterAll(async () => {
    const userIds = [creator.id, collaborator.id, withoutFlag.id];
    await UserSettingOverrides.destroy({ where: { userId: userIds } });
    await User.destroy({ where: { id: userIds } });
    await sequelize.close();
  });

  it('reminds everyone with the feature flag', async () => {
    await remind(creator, collaborator, withoutFlag);

    const link = '/training-report/R01-TR-1234/event-summary';
    expect(await findReminders()).toEqual([
      { userId: creator.id, link, archived: false },
      { userId: collaborator.id, link, archived: false },
    ]);
  });

  it('does not repeat a reminder when the job runs twice in a day', async () => {
    await remind(creator);
    await remind(creator);

    expect(await findReminders()).toHaveLength(1);
  });

  it("replaces the previous cycle's reminder, only for the person reminded", async () => {
    await remind(creator, collaborator);
    await ageReminders();
    await remind(creator);

    expect((await findReminders()).map(({ userId, archived }) => [userId, archived])).toEqual([
      [creator.id, true],
      [collaborator.id, false],
      [creator.id, false],
    ]);
  });

  it('respects the in-app setting', async () => {
    const setting = await UserSettings.findOne({
      where: { key: 'inAppWhenEventDetails20DaysCreatorCollaborator' },
    });
    await UserSettingOverrides.create({
      userId: collaborator.id,
      userSettingId: setting.id,
      value: false,
    });

    await remind(creator, collaborator);

    expect((await findReminders()).map(({ userId }) => userId)).toEqual([creator.id]);
  });

  it('keeps going when one reminder fails', async () => {
    const errorSpy = jest.spyOn(auditLogger, 'error').mockImplementation();
    jest.spyOn(Notification, 'count').mockRejectedValueOnce(new Error('boom'));

    await remind(collaborator, creator);

    expect((await findReminders()).map(({ userId }) => userId)).toEqual([creator.id]);
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });

  it('is archived with a link to the report once event details are done', async () => {
    await remind(creator);
    await archiveEventDetailsNotifications(EVENT_ID);

    expect(await findReminders()).toEqual([
      { userId: creator.id, link: '/training-report/view/R01-TR-1234', archived: true },
    ]);
  });
});
