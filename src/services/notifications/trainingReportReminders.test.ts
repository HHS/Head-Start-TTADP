import { faker } from '@faker-js/faker';
import moment from 'moment';
import { NOTIFICATION_TYPES } from '../../constants';
import { auditLogger } from '../../logger';
import db from '../../models';
import { createUser } from '../../testUtils';
import { getEventDetailsReminders, getSessionDetailsReminders } from '../trainingReportReminders';
import {
  archiveEventDetailsNotifications,
  archiveSessionDetailsNotifications,
  createTrainingReportReminderNotifications,
} from './trainingReport';

jest.mock('../trainingReportReminders', () => ({
  getEventDetailsReminders: jest.fn(),
  getSessionDetailsReminders: jest.fn(),
}));

const {
  EventReportPilot,
  Notification,
  NotificationUserState,
  SessionReportPilot,
  User,
  UserSettings,
  UserSettingOverrides,
  sequelize,
} = db;

const EVENT_ID = 987_654;
const SESSION_ID = 876_543;
const TYPE = NOTIFICATION_TYPES.TRAINING_REPORT_EVENT_INFO_MISSING;
const SESSION_TYPE = NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_INFO_MISSING;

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

  const findReminders = async (where = { entityId: EVENT_ID, type: TYPE }) => {
    const reminders = await Notification.findAll({
      where,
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
    const rows = await Notification.findAll({
      where: { entityId: [EVENT_ID, SESSION_ID], type: [TYPE, SESSION_TYPE] },
    });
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

  beforeEach(() => {
    (getEventDetailsReminders as jest.Mock).mockResolvedValue([]);
    (getSessionDetailsReminders as jest.Mock).mockResolvedValue([]);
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
    await UserSettingOverrides.destroy({ where: { userId: collaborator.id } });
  });

  it('archives the previous reminder of someone who has since turned them off', async () => {
    await remind(creator);
    await ageReminders();
    const setting = await UserSettings.findOne({
      where: { key: 'inAppWhenEventDetails20DaysCreatorCollaborator' },
    });
    await UserSettingOverrides.create({
      userId: creator.id,
      userSettingId: setting.id,
      value: false,
    });

    await remind(creator);

    expect((await findReminders()).map(({ archived }) => archived)).toEqual([true]);
    await UserSettingOverrides.destroy({ where: { userId: creator.id } });
  });

  describe('when a save is in progress as the job runs', () => {
    const actual = jest.requireActual('../trainingReportReminders');
    const startDate = moment().subtract(20, 'days').format('MM/DD/YYYY');
    let event;
    let session;

    beforeEach(async () => {
      event = await EventReportPilot.create({
        ownerId: creator.id,
        pocIds: [],
        collaboratorIds: [],
        regionId: 1,
        eventId: `R01-TR-${faker.string.numeric(8)}`,
        data: { startDate },
      });
      session = await SessionReportPilot.create({ eventId: event.id, data: { startDate } });
    });

    afterEach(async () => {
      await SessionReportPilot.destroy({ where: { id: session.id } });
      await EventReportPilot.destroy({ where: { id: event.id } });
    });

    // saves `data` to the record, and only commits once the job is checking that record again
    const submitDuringJob = async (getReminders, getActualReminders, record, data) => {
      let onRecheck;
      const rechecking = new Promise((resolve) => {
        onRecheck = resolve;
      });
      (getReminders as jest.Mock).mockImplementation(async (today, lockedId) => {
        const reminders = getActualReminders(today, lockedId);
        if (lockedId) onRecheck();
        return (await reminders).filter((reminder) => reminder.event.id === event.id);
      });

      const save = await sequelize.transaction();
      await record.update({ data: { ...record.data, ...data } }, { transaction: save });
      const job = createTrainingReportReminderNotifications();
      await rechecking;
      // long enough for a reminder to be created if the job didn't wait
      await new Promise((resolve) => setTimeout(resolve, 500));
      await save.commit();
      await job;
    };

    it('does not remind anyone if it submits the event details', async () => {
      await submitDuringJob(getEventDetailsReminders, actual.getEventDetailsReminders, event, {
        eventSubmitted: true,
      });

      expect(await Notification.count({ where: { entityId: event.id, type: TYPE } })).toBe(0);
    });

    it('does not remind anyone if it submits the session details', async () => {
      await submitDuringJob(
        getSessionDetailsReminders,
        actual.getSessionDetailsReminders,
        session,
        { collabComplete: true }
      );

      expect(
        await Notification.count({ where: { entityId: session.id, type: SESSION_TYPE } })
      ).toBe(0);
    });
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

  it('reminds people about sessions, and archives only those who are done', async () => {
    const where = { entityId: SESSION_ID, type: SESSION_TYPE };
    (getSessionDetailsReminders as jest.Mock).mockResolvedValue(
      [creator, collaborator].map(({ id }) => ({
        userId: id,
        role: 'creator',
        isPastDue: false,
        event: { id: EVENT_ID, displayId: 'R01-TR-1234' },
        session: { id: SESSION_ID, sessionName: 'Day 1' },
      }))
    );
    await createTrainingReportReminderNotifications();

    const link = `/training-report/R01-TR-1234/session/${SESSION_ID}`;
    const archivedLink = '/training-report/view/R01-TR-1234';
    const byUser = async () =>
      Object.fromEntries((await findReminders(where)).map(({ userId, ...rest }) => [userId, rest]));
    expect(await byUser()).toEqual({
      [creator.id]: { link, archived: false },
      [collaborator.id]: { link, archived: false },
    });

    await archiveSessionDetailsNotifications(SESSION_ID, { userIds: [creator.id] });
    expect(await byUser()).toEqual({
      [creator.id]: { link: archivedLink, archived: true },
      [collaborator.id]: { link, archived: false },
    });

    await archiveSessionDetailsNotifications(SESSION_ID, { removeLink: true });
    expect(await byUser()).toEqual({
      [creator.id]: { link: null, archived: true },
      [collaborator.id]: { link: null, archived: true },
    });
  });
});
