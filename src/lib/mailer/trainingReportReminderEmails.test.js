import { createTransport } from 'nodemailer';
import { EMAIL_ACTIONS } from '../../constants';
import {
  getEventDetailsReminders,
  getSessionDetailsReminders,
} from '../../services/trainingReportReminders';
import { userSettingOverridesById } from '../../services/userSettings';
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
const forSession = (role) => ({ userId: 3, role, isPastDue: false, event, session });

describe('trainingReportReminderEmails', () => {
  const oldEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...oldEnv, SEND_NOTIFICATIONS: 'true', CI: '' };
    notificationQueue.add = jest.fn();
    getEventDetailsReminders.mockResolvedValue([creator, collaborator]);
    getSessionDetailsReminders.mockResolvedValue([]);
    userSettingOverridesById.mockResolvedValue({ value: 'immediately' });
    userById.mockImplementation((id) => Promise.resolve({ id, email: `user${id}@test.gov` }));
  });

  afterAll(() => {
    process.env = oldEnv;
  });

  it('queues an email for each reminder', async () => {
    const queued = await trainingReportReminderEmails();

    expect(queued).toHaveLength(2);
    expect(userSettingOverridesById).toHaveBeenCalledWith(
      1,
      'emailWhenEventDetails20DaysCreatorCollaborator'
    );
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

  it('uses the session setting and link for session details', async () => {
    getEventDetailsReminders.mockResolvedValue([]);
    getSessionDetailsReminders.mockResolvedValue([forSession('poc')]);

    await trainingReportReminderEmails();

    expect(userSettingOverridesById).toHaveBeenCalledTimes(1);
    expect(userSettingOverridesById).toHaveBeenCalledWith(
      3,
      'emailWhenSessionDetails20DaysCreatorCollaborator'
    );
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

  it('only emails people who chose to get reminders immediately', async () => {
    const settings = [undefined, { value: 'never' }, { value: 'today' }];
    getEventDetailsReminders.mockResolvedValue(
      settings.map((_, userId) => ({ ...creator, userId }))
    );
    userSettingOverridesById.mockImplementation((id) => Promise.resolve(settings[id]));

    expect(await trainingReportReminderEmails()).toEqual([]);
    expect(notificationQueue.add).not.toHaveBeenCalled();
  });

  it('skips missing users and no-send addresses', async () => {
    userById
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 2, email: 'no-send_user2@test.gov' });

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
