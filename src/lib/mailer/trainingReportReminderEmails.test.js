import { createTransport } from 'nodemailer';
import { EMAIL_ACTIONS } from '../../constants';
import {
  getEventDetailsReminders,
  getSessionDetailsReminders,
} from '../../services/trainingReportReminders';
import { userSettingOverridesById, usersWithSetting } from '../../services/userSettings';
import { userById } from '../../services/users';
import { notificationQueue, sendTrainingReportNotification, trainingReportReminderEmails } from '.';

jest.mock('bull');
jest.mock('../../services/trainingReportReminders', () => ({
  getEventDetailsReminders: jest.fn(),
  getSessionDetailsReminders: jest.fn(),
}));
jest.mock('../../services/userSettings', () => ({
  userSettingOverridesById: jest.fn(),
  usersWithSetting: jest.fn(),
}));
jest.mock('../../services/users', () => ({ userById: jest.fn() }));

const event = { id: 1, displayId: 'R01-TR-1234', eventName: 'Health & Safety' };
const creator = { userId: 1, role: 'creator', isPastDue: false, event };
const collaborator = { userId: 2, role: 'collaborator', isPastDue: true, event };

const session = { id: 7, sessionName: 'Day 1' };
const EVENT_SETTING = 'emailWhenEventDetails20DaysCreatorCollaborator';
const SESSION_SETTING = 'emailWhenSessionDetails20DaysCreatorCollaborator';
const users = [1, 2, 3].map((id) => ({ id, email: `user${id}@test.gov` }));

const forSession = (role) => ({ userId: 3, role, isPastDue: false, event, session });

describe('trainingReportReminderEmails', () => {
  const oldEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...oldEnv, SEND_NOTIFICATIONS: 'true', CI: '' };
    notificationQueue.add = jest.fn();
    getEventDetailsReminders.mockResolvedValue([creator, collaborator]);
    getSessionDetailsReminders.mockResolvedValue([]);
    usersWithSetting.mockResolvedValue(users);
  });

  afterAll(() => {
    process.env = oldEnv;
  });

  it('queues an email for each reminder', async () => {
    const queued = await trainingReportReminderEmails();

    expect(queued).toHaveLength(2);
    expect(notificationQueue.add).toHaveBeenCalledTimes(2);
    expect(notificationQueue.add).toHaveBeenCalledWith(
      EMAIL_ACTIONS.TRAINING_REPORT_TASK_DUE,
      expect.objectContaining({
        emailTo: ['user1@test.gov'],
        templatePath: 'tr_owner_reminder_event',
        prefix: 'Reminder:',
        eventName: 'Health & Safety',
        displayId: 'R01-TR-1234',
        reportPath: `${process.env.TTA_SMART_HUB_URI}/training-report/R01-TR-1234/event-summary`,
      })
    );
    expect(notificationQueue.add).toHaveBeenCalledWith(
      EMAIL_ACTIONS.TRAINING_REPORT_TASK_DUE,
      expect.objectContaining({
        emailTo: ['user2@test.gov'],
        templatePath: 'tr_collaborator_reminder_event',
        prefix: 'Past due:',
      })
    );
  });

  it('uses the session template and link for session details', async () => {
    getEventDetailsReminders.mockResolvedValue([]);
    getSessionDetailsReminders.mockResolvedValue([forSession('poc')]);

    await trainingReportReminderEmails();

    expect(notificationQueue.add).toHaveBeenCalledWith(
      EMAIL_ACTIONS.TRAINING_REPORT_TASK_DUE,
      expect.objectContaining({
        emailTo: ['user3@test.gov'],
        templatePath: 'tr_poc_reminder_session',
        sessionName: 'Day 1',
        reportPath: `${process.env.TTA_SMART_HUB_URI}/training-report/R01-TR-1234/session/7`,
      })
    );
  });

  it.each([
    [EVENT_SETTING, 'tr_owner_reminder_event'],
    [SESSION_SETTING, 'tr_owner_reminder_session'],
  ])('only emails people who chose "immediately" for %s', async (chosen, templatePath) => {
    getSessionDetailsReminders.mockResolvedValue([{ ...forSession('creator'), userId: 1 }]);
    usersWithSetting.mockImplementation((key, values) =>
      Promise.resolve(key === chosen && values.includes('immediately') ? [users[0]] : [])
    );

    const queued = await trainingReportReminderEmails();

    expect(queued.map((data) => [data.emailTo, data.templatePath])).toEqual([
      [['user1@test.gov'], templatePath],
    ]);
    expect(notificationQueue.add).toHaveBeenCalledTimes(1);
  });

  it('looks up recipients once per setting, and still sends an email per session', async () => {
    getEventDetailsReminders.mockResolvedValue([]);
    getSessionDetailsReminders.mockResolvedValue(
      [7, 8, 9].flatMap((id) =>
        [1, 2].map((userId) => ({ ...forSession('poc'), userId, session: { ...session, id } }))
      )
    );

    const queued = await trainingReportReminderEmails();

    expect(
      queued.map(({ emailTo, reportPath }) => [emailTo[0], reportPath.split('/').pop()])
    ).toEqual([
      ['user1@test.gov', '7'],
      ['user2@test.gov', '7'],
      ['user1@test.gov', '8'],
      ['user2@test.gov', '8'],
      ['user1@test.gov', '9'],
      ['user2@test.gov', '9'],
    ]);
    expect(usersWithSetting).toHaveBeenCalledTimes(2);
    expect(userSettingOverridesById).not.toHaveBeenCalled();
    expect(userById).not.toHaveBeenCalled();
  });

  it('skips no-send addresses', async () => {
    usersWithSetting.mockResolvedValue([{ id: 2, email: 'no-send_user2@test.gov' }]);

    expect(await trainingReportReminderEmails()).toEqual([]);
    expect(notificationQueue.add).not.toHaveBeenCalled();
  });

  it.each([
    [creator, 'Reminder:', 'assigned as an event creator'],
    [collaborator, 'Past due:', 'added as an event collaborator'],
  ])('renders the email for $role', async (reminder, prefix, role) => {
    getEventDetailsReminders.mockResolvedValue([reminder]);
    const [data] = await trainingReportReminderEmails();

    const email = await sendTrainingReportNotification(
      { data },
      createTransport({ jsonTransport: true })
    );
    const { subject, text } = JSON.parse(email.message);

    expect(subject).toBe(`${prefix} Submit event details for Training Report R01-TR-1234`);
    expect(text).toContain(`This is a reminder that you have been ${role} on a Training Report.`);
    expect(text).toContain('Event: Health & Safety\nEvent ID: R01-TR-1234');
    expect(text).toContain('Submit the event details in the TTA Hub.');
    expect(text).not.toContain('Session:');
  });

  it.each([
    ['creator', 'assigned as an event creator'],
    ['collaborator', 'assigned as an event collaborator'],
    ['poc', 'added as a regional point of contact'],
  ])('renders the session email for %s', async (role, wording) => {
    getEventDetailsReminders.mockResolvedValue([]);
    getSessionDetailsReminders.mockResolvedValue([forSession(role)]);
    const [data] = await trainingReportReminderEmails();

    const email = await sendTrainingReportNotification(
      { data },
      createTransport({ jsonTransport: true })
    );
    const { subject, text } = JSON.parse(email.message);

    expect(subject).toBe('Reminder: Submit session details for Training Report R01-TR-1234');
    expect(text).toContain(
      `This is a reminder that you have been ${wording} on a Training Report.`
    );
    expect(text).toContain('Event: Health & Safety\nEvent ID: R01-TR-1234\nSession: Day 1');
    expect(text).toContain('Submit the session details in the TTA Hub.');
  });
});
