import { CronJob } from 'cron';
import { auditLogger, logger } from '../logger';
import { closeExpiredSurveyDefinitions } from '../services/feedbackSurveyDefinitions';
import { deleteExpiredArchivedNotifications } from '../services/notifications';
import deleteOldRecords from '../tools/dbMaintenance';
import { dailyNightSched, lastDayOfMonth, runCronJobs, sendEmailDigests } from './cron';
import {
  DIGEST_CONFIG,
  digestForSetting,
  recipientApprovedDigest,
  trainingReportTaskDueNotifications,
} from './mailer';
import updateGrantsRecipients from './updateGrantsRecipients';

jest.mock('cron', () => ({
  CronJob: jest.fn().mockImplementation((schedule, jobFunction) => ({
    start: jest.fn(),
    schedule,
    jobFunction,
  })),
}));

jest.mock('../logger', () => ({
  auditLogger: {
    error: jest.fn(),
  },
  logger: {
    error: jest.fn(),
    info: jest.fn(),
  },
}));

jest.mock('./updateGrantsRecipients');
jest.mock('../tools/dbMaintenance');
jest.mock('../services/notifications', () => ({
  deleteExpiredArchivedNotifications: jest.fn(),
}));
jest.mock('../services/feedbackSurveyDefinitions', () => ({
  closeExpiredSurveyDefinitions: jest.fn(),
}));
jest.mock('./mailer', () => ({
  DIGEST_CONFIG: {
    collaboratorAction: {
      settingKey: 'collaborator',
      reportFetcher: 'collaboratorFetcher',
      actionType: 'collaboratorAction',
      logKey: 'CollaboratorDigest',
    },
    changesRequestedAction: {
      settingKey: 'changesRequested',
      reportFetcher: 'changesRequestedFetcher',
      actionType: 'changesRequestedAction',
      logKey: 'ChangesRequestedDigest',
    },
    submittedAction: {
      settingKey: 'submitted',
      reportFetcher: 'submittedFetcher',
      actionType: 'submittedAction',
      logKey: 'SubmittedDigest',
    },
    approvedAction: {
      settingKey: 'approved',
      reportFetcher: 'approvedFetcher',
      actionType: 'approvedAction',
      logKey: 'ApprovedDigest',
    },
  },
  digestForSetting: jest.fn().mockResolvedValue('digestForSetting'),
  recipientApprovedDigest: jest.fn().mockReturnValue('recipientApprovedDigest'),
  trainingReportTaskDueNotifications: jest
    .fn()
    .mockReturnValue('trainingReportTaskDueNotifications'),
}));

describe('cron', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  const getScheduledJob = (jobName) => {
    const job = CronJob.mock.results
      .map(({ value }) => value)
      .find(({ jobFunction }) => jobFunction.name === jobName);

    expect(job).toBeDefined();
    return job;
  };

  describe('lastDayOfMonth', () => {
    it('returns true if it is the last day of the month', () => {
      const today = new Date('September 30, 2022 10:00:00');
      expect(lastDayOfMonth(today)).toBe(true);
    });

    it('returns false if it is not the last day of the month', () => {
      const today = new Date('February 28, 2024 10:00:00');
      expect(lastDayOfMonth(today)).toBe(false);
    });
  });

  describe('runCronJobs', () => {
    let envBackup;

    beforeEach(() => {
      envBackup = { ...process.env };
    });

    afterEach(() => {
      process.env = envBackup;
      jest.restoreAllMocks();
    });

    it('does not start cron jobs if CF_INSTANCE_INDEX is not 0', () => {
      process.env.CF_INSTANCE_INDEX = '1';
      process.env.NODE_ENV = 'production';

      runCronJobs();

      expect(CronJob).not.toHaveBeenCalled();
    });

    it('does not start cron jobs if NODE_ENV is not production', () => {
      process.env.CF_INSTANCE_INDEX = '0';
      process.env.NODE_ENV = 'development';

      runCronJobs();

      expect(CronJob).not.toHaveBeenCalled();
    });

    it('does not start the updateGrantsRecipients job if TTA_SMART_HUB_URI is non-production', () => {
      process.env.CF_INSTANCE_INDEX = '0';
      process.env.NODE_ENV = 'production';
      process.env.TTA_SMART_HUB_URI = 'https://staging.app.com';

      runCronJobs();

      expect(updateGrantsRecipients).not.toHaveBeenCalled();
    });

    it('starts all cron jobs in production on instance 0', () => {
      process.env.CF_INSTANCE_INDEX = '0';
      process.env.NODE_ENV = 'production';
      process.env.TTA_SMART_HUB_URI = 'https://tta-smart-hub.app.cloud.gov';

      runCronJobs();

      expect(CronJob).toHaveBeenCalledTimes(6);
    });

    it('starts all cron jobs in production on instance 0 non-cloud.gov', () => {
      process.env.CF_INSTANCE_INDEX = '0';
      process.env.NODE_ENV = 'production';
      process.env.TTA_SMART_HUB_URI = 'https://tta-smart-hub.anything.else';

      runCronJobs();

      expect(CronJob).toHaveBeenCalledTimes(7);
    });

    it('runs the updateGrantsRecipients job on schedule', () => {
      process.env.CF_INSTANCE_INDEX = '0';
      process.env.NODE_ENV = 'production';
      process.env.TTA_SMART_HUB_URI = 'https://tta-smart-hub.anything.else';

      runCronJobs();
      const { jobFunction } = getScheduledJob('runUpdateJob');

      jobFunction();

      expect(updateGrantsRecipients).toHaveBeenCalled();
    });

    it('catches rejected HSES imports and logs the error without rejecting the scheduled job', async () => {
      process.env.CF_INSTANCE_INDEX = '0';
      process.env.NODE_ENV = 'production';
      process.env.TTA_SMART_HUB_URI = 'https://tta-smart-hub.anything.else';
      const error = new Error("Invalid value { '$': { 'xsi:nil': 'true' } }");
      updateGrantsRecipients.mockRejectedValueOnce(error);

      runCronJobs();
      const { jobFunction } = getScheduledJob('runUpdateJob');

      // Await the callback directly so a regression fails this assertion instead of
      // emitting an unhandled rejection that could terminate the Jest process.
      await expect(jobFunction()).resolves.toBe(false);

      expect(updateGrantsRecipients).toHaveBeenCalledTimes(1);
      expect(auditLogger.error).toHaveBeenCalledWith(
        `Error processing HSES file: ${error.message}`
      );
      expect(logger.error).toHaveBeenCalledWith(`HSES file Error: ${error.message}`);
      expect(logger.error).toHaveBeenCalledWith(error.stack);
    });

    it('runs the daily email job on schedule', async () => {
      process.env.CF_INSTANCE_INDEX = '0';
      process.env.NODE_ENV = 'production';
      process.env.TTA_SMART_HUB_URI = 'https://tta-smart-hub.anything.else';

      runCronJobs();
      const { jobFunction } = getScheduledJob('runDailyEmailJob');

      await jobFunction();

      expect(digestForSetting).toHaveBeenCalledTimes(Object.values(DIGEST_CONFIG).length);
      expect(digestForSetting).toHaveBeenNthCalledWith(1, {
        ...Object.values(DIGEST_CONFIG)[0],
        freq: 'today',
        subjectFreq: 'daily',
      });
      expect(digestForSetting).toHaveBeenNthCalledWith(2, {
        ...Object.values(DIGEST_CONFIG)[1],
        freq: 'today',
        subjectFreq: 'daily',
      });
      expect(digestForSetting).toHaveBeenNthCalledWith(3, {
        ...Object.values(DIGEST_CONFIG)[2],
        freq: 'today',
        subjectFreq: 'daily',
      });
      expect(digestForSetting).toHaveBeenNthCalledWith(4, {
        ...Object.values(DIGEST_CONFIG)[3],
        freq: 'today',
        subjectFreq: 'daily',
      });
      expect(recipientApprovedDigest).toHaveBeenCalledWith('today', 'daily');
    });

    it('runs the weekly email job on schedule', async () => {
      process.env.CF_INSTANCE_INDEX = '0';
      process.env.NODE_ENV = 'production';
      process.env.TTA_SMART_HUB_URI = 'https://tta-smart-hub.anything.else';

      runCronJobs();
      const { jobFunction } = getScheduledJob('runWeeklyEmailJob');

      await jobFunction();

      expect(digestForSetting).toHaveBeenCalledTimes(Object.values(DIGEST_CONFIG).length);
      expect(digestForSetting).toHaveBeenNthCalledWith(1, {
        ...Object.values(DIGEST_CONFIG)[0],
        freq: 'this week',
        subjectFreq: 'weekly',
      });
      expect(digestForSetting).toHaveBeenNthCalledWith(2, {
        ...Object.values(DIGEST_CONFIG)[1],
        freq: 'this week',
        subjectFreq: 'weekly',
      });
      expect(digestForSetting).toHaveBeenNthCalledWith(3, {
        ...Object.values(DIGEST_CONFIG)[2],
        freq: 'this week',
        subjectFreq: 'weekly',
      });
      expect(digestForSetting).toHaveBeenNthCalledWith(4, {
        ...Object.values(DIGEST_CONFIG)[3],
        freq: 'this week',
        subjectFreq: 'weekly',
      });
      expect(recipientApprovedDigest).toHaveBeenCalledWith('this week', 'weekly');
    });

    it('runs the monthly email job only on the last day of the month', async () => {
      process.env.CF_INSTANCE_INDEX = '0';
      process.env.NODE_ENV = 'production';
      process.env.TTA_SMART_HUB_URI = 'https://tta-smart-hub.anything.else';
      const date = new Date('September 30, 2022 10:00:00');
      jest.spyOn(global, 'Date').mockImplementation(() => date);

      runCronJobs();
      const { jobFunction } = getScheduledJob('runMonthlyEmailJob');

      await jobFunction();

      expect(digestForSetting).toHaveBeenCalledTimes(Object.values(DIGEST_CONFIG).length);
      expect(digestForSetting).toHaveBeenNthCalledWith(1, {
        ...Object.values(DIGEST_CONFIG)[0],
        freq: 'this month',
        subjectFreq: 'monthly',
      });
      expect(digestForSetting).toHaveBeenNthCalledWith(2, {
        ...Object.values(DIGEST_CONFIG)[1],
        freq: 'this month',
        subjectFreq: 'monthly',
      });
      expect(digestForSetting).toHaveBeenNthCalledWith(3, {
        ...Object.values(DIGEST_CONFIG)[2],
        freq: 'this month',
        subjectFreq: 'monthly',
      });
      expect(digestForSetting).toHaveBeenNthCalledWith(4, {
        ...Object.values(DIGEST_CONFIG)[3],
        freq: 'this month',
        subjectFreq: 'monthly',
      });
      expect(recipientApprovedDigest).toHaveBeenCalledWith('this month', 'monthly');
    });

    it('runs the audit log cleanup job on schedule', async () => {
      process.env.CF_INSTANCE_INDEX = '0';
      process.env.NODE_ENV = 'production';
      process.env.TTA_SMART_HUB_URI = 'https://tta-smart-hub.app.cloud.gov';

      runCronJobs();
      const { jobFunction } = getScheduledJob('runDBCleanupJob');

      await jobFunction();

      expect(deleteOldRecords).toHaveBeenCalled();
    });

    it('schedules the notification cleanup job on the nightly cron and starts it', () => {
      process.env.CF_INSTANCE_INDEX = '0';
      process.env.NODE_ENV = 'production';
      process.env.TTA_SMART_HUB_URI = 'https://tta-smart-hub.app.cloud.gov';

      runCronJobs();
      const job = getScheduledJob('runNotificationCleanupJob');

      expect(job.schedule).toBe(dailyNightSched);
      expect(job.start).toHaveBeenCalled();
    });

    it('runs the notification cleanup job on schedule', async () => {
      process.env.CF_INSTANCE_INDEX = '0';
      process.env.NODE_ENV = 'production';
      process.env.TTA_SMART_HUB_URI = 'https://tta-smart-hub.app.cloud.gov';
      deleteExpiredArchivedNotifications.mockResolvedValueOnce(5);

      runCronJobs();
      const { jobFunction } = getScheduledJob('runNotificationCleanupJob');

      await jobFunction();

      expect(logger.info).toHaveBeenCalledWith('Starting expired archived notification cleanup');
      expect(deleteExpiredArchivedNotifications).toHaveBeenCalled();
      expect(logger.info).toHaveBeenCalledWith(
        'Completed expired archived notification cleanup (5 deleted)'
      );
    });

    it('schedules the feedback survey close job on the nightly cron and starts it', () => {
      process.env.CF_INSTANCE_INDEX = '0';
      process.env.NODE_ENV = 'production';
      process.env.TTA_SMART_HUB_URI = 'https://tta-smart-hub.app.cloud.gov';

      runCronJobs();
      const job = getScheduledJob('runCloseExpiredFeedbackSurveysJob');

      expect(job.schedule).toBe(dailyNightSched);
      expect(job.start).toHaveBeenCalled();
    });

    it('runs the feedback survey close job on schedule', async () => {
      process.env.CF_INSTANCE_INDEX = '0';
      process.env.NODE_ENV = 'production';
      process.env.TTA_SMART_HUB_URI = 'https://tta-smart-hub.app.cloud.gov';
      closeExpiredSurveyDefinitions.mockResolvedValueOnce(2);

      runCronJobs();
      const { jobFunction } = getScheduledJob('runCloseExpiredFeedbackSurveysJob');

      await jobFunction();

      expect(logger.info).toHaveBeenCalledWith('Starting expired feedback survey close');
      expect(closeExpiredSurveyDefinitions).toHaveBeenCalled();
      expect(logger.info).toHaveBeenCalledWith(
        'Completed expired feedback survey close (2 closed)'
      );
    });

    it('logs feedback survey close errors without throwing', async () => {
      process.env.CF_INSTANCE_INDEX = '0';
      process.env.NODE_ENV = 'production';
      process.env.TTA_SMART_HUB_URI = 'https://tta-smart-hub.app.cloud.gov';
      const error = new Error('survey close failed');
      closeExpiredSurveyDefinitions.mockRejectedValueOnce(error);

      runCronJobs();
      const { jobFunction } = getScheduledJob('runCloseExpiredFeedbackSurveysJob');

      await expect(jobFunction()).resolves.toBeUndefined();

      expect(auditLogger.error).toHaveBeenCalledWith(
        'Error processing Feedback Survey Close job: survey close failed'
      );
      expect(logger.error).toHaveBeenCalledWith('Feedback Survey Close Error: survey close failed');
    });

    it('logs audit log cleanup errors with normalized messages and stack details', async () => {
      process.env.CF_INSTANCE_INDEX = '0';
      process.env.NODE_ENV = 'production';
      process.env.TTA_SMART_HUB_URI = 'https://tta-smart-hub.app.cloud.gov';
      const error = new Error('cleanup failed');
      deleteOldRecords.mockRejectedValueOnce(error);

      runCronJobs();
      const { jobFunction } = getScheduledJob('runDBCleanupJob');

      await jobFunction();

      expect(auditLogger.error).toHaveBeenCalledWith(
        'Error processing Audit Log Cleanup job: cleanup failed'
      );
      expect(logger.error).toHaveBeenCalledWith('Audit Log Cleanup Error: cleanup failed');
      expect(logger.error).toHaveBeenCalledWith(error.stack);
    });

    it('logs notification cleanup errors without throwing', async () => {
      process.env.CF_INSTANCE_INDEX = '0';
      process.env.NODE_ENV = 'production';
      process.env.TTA_SMART_HUB_URI = 'https://tta-smart-hub.app.cloud.gov';
      const error = new Error('notification cleanup failed');
      deleteExpiredArchivedNotifications.mockRejectedValueOnce(error);

      runCronJobs();
      const { jobFunction } = getScheduledJob('runNotificationCleanupJob');

      await expect(jobFunction()).resolves.toBeUndefined();

      expect(auditLogger.error).toHaveBeenCalledWith(
        'Error processing Notification Cleanup job: notification cleanup failed'
      );
      expect(logger.error).toHaveBeenCalledWith(
        'Notification Cleanup Error: notification cleanup failed'
      );
      expect(logger.error).toHaveBeenCalledWith(error.stack);
    });

    it('logs non-error cron failures without losing object details', async () => {
      process.env.CF_INSTANCE_INDEX = '0';
      process.env.NODE_ENV = 'production';
      process.env.TTA_SMART_HUB_URI = 'https://tta-smart-hub.anything.else';
      digestForSetting.mockRejectedValueOnce({ reason: 'digest failed' });

      runCronJobs();
      const { jobFunction } = getScheduledJob('runDailyEmailJob');

      await jobFunction();

      expect(auditLogger.error).toHaveBeenCalledWith(
        'Error processing daily Email Digest job: {"reason":"digest failed"}'
      );
      expect(logger.error).toHaveBeenCalledWith(
        'daily Email Digest Error: {"reason":"digest failed"}'
      );
      expect(logger.error).toHaveBeenCalledWith({ reason: 'digest failed' });
    });

    it('does not run the monthly email job if not the last day of the month', async () => {
      process.env.CF_INSTANCE_INDEX = '0';
      process.env.NODE_ENV = 'production';
      process.env.TTA_SMART_HUB_URI = 'https://tta-smart-hub.anything.else';
      const date = new Date('September 29, 2022 10:00:00');
      jest.spyOn(global, 'Date').mockImplementation(() => date);

      runCronJobs();
      const { jobFunction } = getScheduledJob('runMonthlyEmailJob');

      await jobFunction();

      expect(digestForSetting).not.toHaveBeenCalled();
      expect(recipientApprovedDigest).not.toHaveBeenCalled();
    });
  });

  describe('sendEmailDigests', () => {
    const originalSend = process.env.SEND_TRAININGREPORTTASKDUENOTIFICATION;

    afterEach(() => {
      process.env.SEND_TRAININGREPORTTASKDUENOTIFICATION = originalSend;
    });

    it('runs every digest for the frequency and returns the number queued', async () => {
      digestForSetting.mockResolvedValue([{}, {}]);
      recipientApprovedDigest.mockResolvedValue([{}]);

      const queued = await sendEmailDigests('WEEKLY');

      expect(digestForSetting).toHaveBeenCalledTimes(Object.keys(DIGEST_CONFIG).length);
      expect(digestForSetting).toHaveBeenCalledWith({
        ...DIGEST_CONFIG.approvedAction,
        freq: 'this week',
        subjectFreq: 'weekly',
      });
      expect(recipientApprovedDigest).toHaveBeenCalledWith('this week', 'weekly');
      expect(trainingReportTaskDueNotifications).not.toHaveBeenCalled();
      expect(queued).toBe(Object.keys(DIGEST_CONFIG).length * 2 + 1);
    });

    it('sends training report task due notifications when requested and enabled', async () => {
      process.env.SEND_TRAININGREPORTTASKDUENOTIFICATION = 'true';
      digestForSetting.mockResolvedValue([]);
      recipientApprovedDigest.mockResolvedValue([]);

      await sendEmailDigests('DAILY', { includeTrainingReport: true });

      expect(trainingReportTaskDueNotifications).toHaveBeenCalledWith('today');
    });

    it('runs the remaining digests before rejecting when one fails', async () => {
      process.env.SEND_TRAININGREPORTTASKDUENOTIFICATION = 'true';
      digestForSetting.mockRejectedValueOnce(new Error('boom')).mockResolvedValue([]);
      recipientApprovedDigest.mockResolvedValue([]);

      await expect(sendEmailDigests('DAILY', { includeTrainingReport: true })).rejects.toThrow(
        'boom'
      );

      expect(digestForSetting).toHaveBeenCalledTimes(Object.keys(DIGEST_CONFIG).length);
      expect(recipientApprovedDigest).toHaveBeenCalledWith('today', 'daily');
      expect(trainingReportTaskDueNotifications).toHaveBeenCalledWith('today');
    });

    it('rejects when a digest fails after earlier digests were queued', async () => {
      digestForSetting
        .mockResolvedValueOnce([{}, {}])
        .mockRejectedValueOnce(new Error('Redis down'))
        .mockResolvedValue([]);
      recipientApprovedDigest.mockResolvedValue([]);

      await expect(sendEmailDigests('WEEKLY')).rejects.toThrow('Redis down');
    });
  });
});
