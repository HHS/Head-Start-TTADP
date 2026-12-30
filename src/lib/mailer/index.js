/* istanbul ignore file: tested but not showing up in coverage */
/* eslint-disable @typescript-eslint/return-await */

import Email from 'email-templates';
import { lowerCase, uniq } from 'lodash';
import moment from 'moment';
import { createTransport } from 'nodemailer';
import * as path from 'path';
import { QueryTypes } from 'sequelize';
import { EMAIL_ACTIONS, EMAIL_DIGEST_FREQ, USER_SETTINGS } from '../../constants';
import { auditLogger, logger } from '../../logger';
import { sequelize } from '../../models';
import {
  activityReportsApprovedByDate,
  activityReportsChangesRequestedByDate,
  activityReportsSubmittedByDate,
  activityReportsSubmittedWhereCollaboratorByDate,
  activityReportsSubmittedWhereCreatorByDate,
  activityReportsWhereCollaboratorByDate,
} from '../../services/activityReports';
import {
  getSessionNeedsActionPocIds,
  getSessionResubmittedRecipientIds,
} from '../../services/eventFlow';
import { monitoringReportsDeliveredInRegionByDate } from '../../services/monitoringDeliveries';
import {
  trainingReportsImportedByDate,
  trainingReportsWhereCollaboratorByDate,
  trainingReportsWherePocByDate,
  trainingReportsWhereSessionNeedsActionByDate,
  trainingReportsWhereSessionSubmittedByDate,
} from '../../services/trainingReportDigests';
import { userSettingOverridesById, usersWithSetting } from '../../services/userSettings';
import { userById } from '../../services/users';
import referenceData from '../../workers/referenceData';
import transactionQueueWrapper from '../../workers/transactionWrapper';
import newQueue, { increaseListeners } from '../queue';
import logEmailNotification, { logDigestEmailNotification } from './logNotifications';

export const notificationQueue = newQueue('notifications');

const {
  SMTP_HOST,
  SMTP_PORT,
  SMTP_USER,
  SMTP_PASSWORD,
  SMTP_SECURE,
  SMTP_IGNORE_TLS,
  NODE_ENV,
  SEND_NON_PRODUCTION_NOTIFICATIONS,
} = process.env;

// nodemailer expects these values as a boolean.
const secure = SMTP_SECURE !== 'false';
const ignoreTLS = SMTP_IGNORE_TLS !== 'false';

const defaultTransport = createTransport({
  host: SMTP_HOST,
  port: SMTP_PORT,
  secure,
  ignoreTLS,
  auth: {
    user: SMTP_USER,
    pass: SMTP_PASSWORD,
  },
});

const send = NODE_ENV === 'production' || SEND_NON_PRODUCTION_NOTIFICATIONS === 'true';

const createEmailSender = (transport = defaultTransport) => {
  const { FROM_EMAIL_ADDRESS } = process.env;
  return new Email({
    message: { from: FROM_EMAIL_ADDRESS },
    send,
    transport,
    htmlToText: { wordwrap: 120 },
    preview: false,
  });
};

const sendIfEnabled = (emailAddresses, sendFn) => {
  if (process.env.SEND_NOTIFICATIONS !== 'true') return null;
  const toEmails = filterAndDeduplicateEmails(emailAddresses);
  if (toEmails.length === 0) return null;
  return sendFn(toEmails);
};

const emailTemplatePath = path.join(process.cwd(), 'email_templates');

// Returns the queue add promise so callers that must know the job reached Redis can await it.
const enqueueNotification = (action, data) => {
  try {
    return notificationQueue.add(action, { ...data, ...referenceData() });
  } catch (err) {
    auditLogger.error(err);
    return undefined;
  }
};

/**
 * Converts the timeframe to SQL friendly string.
 *
 * @param {String} freq - frequency of the needs action digests (daily/weekly/monthly)
 *
 */
export const frequencyToInterval = (freq) => {
  let date = null;
  switch (freq) {
    case EMAIL_DIGEST_FREQ.DAILY:
      date = "NOW() - INTERVAL '1 DAY'";
      break;
    case EMAIL_DIGEST_FREQ.WEEKLY:
      date = "NOW() - INTERVAL '1 WEEK'";
      break;
    case EMAIL_DIGEST_FREQ.MONTHLY:
      date = "NOW() - INTERVAL '1 MONTH'";
      break;
    default:
      break;
  }
  return date;
};

/**
 * Filters and deduplicates an array of email addresses, removing duplicates
 * and excluding email addresses that start with 'no-send_'.
 *
 * @param {string[]} emails - An array of email addresses to filter and deduplicate.
 * @returns {string[]} - A deduplicated and filtered array of email addresses.
 */
export const filterAndDeduplicateEmails = (emails) => {
  const filteredEmails = emails
    .flat()
    .filter((email) => typeof email === 'string' && !email.startsWith('no-send_'))
    .filter((email, index, array) => array.indexOf(email) === index);

  return filteredEmails;
};

export const onFailedNotification = (job, error) => {
  if (job.data.reports && Array.isArray(job.data.reports)) {
    job.data.reports.forEach((report) => {
      auditLogger.error(
        `job ${job.name} failed for report ${report.displayId} with error ${error}`
      );
    });
    logDigestEmailNotification(job, false, error);
  } else {
    auditLogger.error(
      `job ${job.name} failed for report ${job.data.report?.displayId || 'unknown'} with error ${error}`
    );
    logEmailNotification(job, false, error);
  }
};

export const onCompletedNotification = (job, result) => {
  if (job.data.reports && Array.isArray(job.data.reports)) {
    job.data.reports.forEach((report) => {
      if (result != null) {
        logger.info(`Successfully sent ${job.name} notification for ${report.displayId}`);
        logDigestEmailNotification(job, true, result);
      } else {
        logger.info(
          `Did not send ${job.name} notification for ${report.displayId} preferences are not set or marked as "no-send"`
        );
      }
    });
  } else if (result != null) {
    logger.info(
      `Successfully sent ${job.name} notification for ${job.data.report.displayId || job.data}`
    );
    logEmailNotification(job, true, result);
  } else {
    logger.info(
      `Did not send ${job.name} notification for ${job.data.report.displayId || job.data} preferences are not set or marked as "no-send"`
    );
  }
};

/**
 * Process function for changesRequested jobs added to notification queue
 * Sends group email to report author and collaborators about a single approver's requested changes
 */
export const notifyChangesRequested = (job, transport = defaultTransport) => {
  if (process.env.SEND_NOTIFICATIONS !== 'true') return null;

  const {
    report,
    approver,
    authorWithSetting,
    collabsWithSettings = [],
    approversWithSettings = [],
  } = job.data;
  const { id, displayId } = report;
  const approverEmail = approver.user.email;
  const approverName = approver.user.name;
  const approverNote = approver.note;
  logger.debug(
    `MAILER: Notifying users that ${approverEmail} requested changes on report ${displayId}`
  );

  const collabArray = collabsWithSettings.map((c) => c.user.email);
  const approverArray = approversWithSettings.map((a) => a.user.email);
  const reportPath = `${process.env.TTA_SMART_HUB_URI}/activity-reports/${id}`;

  const locals = {
    managerName: approverName,
    reportPath,
    displayId,
    comments: approverNote,
  };

  // The author, collaborators, and remaining approvers each get their own template:
  // the author and collaborators need to make changes and resubmit (with distinct copy so
  // collaborators are told they are a collaborator), while the approvers review/approve.
  const authorAddresses = [];
  if (authorWithSetting) {
    authorAddresses.push(authorWithSetting.email);
  }

  return Promise.all([
    sendIfEnabled(authorAddresses, (toEmails) =>
      createEmailSender(transport).send({
        template: path.resolve(emailTemplatePath, 'changes_requested_by_manager'),
        message: {
          to: toEmails,
        },
        locals,
      })
    ),
    sendIfEnabled(collabArray, (toEmails) =>
      createEmailSender(transport).send({
        template: path.resolve(emailTemplatePath, 'changes_requested_by_manager_collaborator'),
        message: {
          to: toEmails,
        },
        locals,
      })
    ),
    sendIfEnabled(approverArray, (toEmails) =>
      createEmailSender(transport).send({
        template: path.resolve(emailTemplatePath, 'changes_requested_by_manager_approver'),
        message: {
          to: toEmails,
        },
        locals,
      })
    ),
  ]);
};

/**
 * Process function for reportApproved jobs added to notification queue
 * Sends group email to report author and collaborators about approved status
 */
export const notifyReportApproved = (job, transport = defaultTransport) => {
  if (process.env.SEND_NOTIFICATIONS !== 'true') return null;

  const addresses = [];
  const { report, authorWithSetting, collabsWithSettings = [], approverName } = job.data;
  const { id, displayId } = report;
  logger.info(`MAILER: Notifying users that report ${displayId} was approved.`);
  const collaboratorEmailAddresses = collabsWithSettings.map((c) => c.user.email);
  const reportPath = `${process.env.TTA_SMART_HUB_URI}/activity-reports/${id}`;
  if (authorWithSetting) {
    addresses.push(authorWithSetting.email);
  }
  if (collaboratorEmailAddresses && collaboratorEmailAddresses.length > 0) {
    addresses.push(collaboratorEmailAddresses);
  }

  return sendIfEnabled(addresses, (toEmails) =>
    createEmailSender(transport).send({
      template: path.resolve(emailTemplatePath, 'report_approved'),
      message: {
        to: toEmails,
      },
      locals: {
        reportPath,
        displayId,
        approverName,
      },
    })
  );
};

/**
 * Process function for approverReportApproved jobs added to the notification queue.
 * Sends an email to the report's other approvers telling them that an approver approved it.
 */
export const notifyApproverReportApproved = (job, transport = defaultTransport) => {
  if (process.env.SEND_NOTIFICATIONS !== 'true') return null;

  const { report, approversWithSettings = [], approverName } = job.data;
  const { id, displayId } = report;
  logger.info(
    `MAILER: Notifying approvers that report ${displayId} was approved by ${approverName}.`
  );
  const approverEmailAddresses = approversWithSettings.map((a) => a.user.email);
  const reportPath = `${process.env.TTA_SMART_HUB_URI}/activity-reports/${id}`;

  return sendIfEnabled(approverEmailAddresses, (toEmails) =>
    createEmailSender(transport).send({
      template: path.resolve(emailTemplatePath, 'report_approved_approver'),
      message: {
        to: toEmails,
      },
      locals: {
        reportPath,
        displayId,
        approverName,
      },
    })
  );
};

export const notifyRecipientReportApproved = (job, transport = defaultTransport) => {
  if (process.env.SEND_NOTIFICATIONS !== 'true') return null;

  const { report, programSpecialists } = job.data;
  const { id, displayId } = report;

  logger.info(
    `MAILER: Attempting to notify program specialists that report ${displayId} was approved because they have grants associated with it.`
  );
  const addresses = programSpecialists.map((c) => c.email);

  return sendIfEnabled(addresses, (toEmails) => {
    logger.info(
      `MAILER: Notifying program specialists that report ${displayId} was approved because they have grants associated with it.`
    );

    const reportPath = `${process.env.TTA_SMART_HUB_URI}/activity-reports/${id}`;
    return createEmailSender(transport).send({
      template: path.resolve(emailTemplatePath, 'recipient_report_approved'),
      message: { to: toEmails },
      locals: { reportPath, displayId },
    });
  });
};
/**
 * Process function for approverAssigned jobs added to notification queue
 * Sends email to user about new ability to approve a report
 */
export const notifyApproverAssigned = (job, transport = defaultTransport) => {
  if (process.env.SEND_NOTIFICATIONS !== 'true') return null;

  const { report, newApprover, isResubmission = false } = job.data;
  const { id, displayId } = report;
  const approverEmail = newApprover.user.email;
  logger.debug(
    `MAILER: Attempting to notify ${approverEmail} that they were requested to approve report ${displayId}`
  );

  return sendIfEnabled([approverEmail], (toEmails) => {
    logger.debug(
      `MAILER: Notifying ${approverEmail} that they were requested to approve report ${displayId}`
    );
    const reportPath = `${process.env.TTA_SMART_HUB_URI}/activity-reports/${id}`;
    return createEmailSender(transport).send({
      template: path.resolve(emailTemplatePath, 'manager_approval_requested'),
      message: {
        to: toEmails,
      },
      locals: {
        reportPath,
        displayId,
        isResubmission,
      },
    });
  });
};

/**
 * Process function for collaboratorAssigned jobs added to notification queue
 * Sends email to user about new ability to edit a report
 */
export const notifyCollaboratorAssigned = (job, transport = defaultTransport) => {
  if (process.env.SEND_NOTIFICATIONS !== 'true') return null;

  const { report, newCollaborator } = job.data;
  const { id, displayId } = report;
  logger.debug(
    `MAILER: Attempting to notify ${newCollaborator.email} that they were added as a collaborator to report ${report.displayId}`
  );

  const reportPath = `${process.env.TTA_SMART_HUB_URI}/activity-reports/${id}`;
  return sendIfEnabled([newCollaborator.email], (toEmails) => {
    logger.debug(
      `MAILER: Notifying ${newCollaborator.email} that they were added as a collaborator to report ${report.displayId}`
    );

    return createEmailSender(transport).send({
      template: path.resolve(emailTemplatePath, 'collaborator_added'),
      message: {
        to: toEmails,
      },
      locals: {
        reportPath,
        displayId,
      },
    });
  });
};

/**
 * Process function for collaboratorReportSubmittedForReview jobs added to notification queue.
 * Sends email to a collaborator when the report they are on is submitted for approval.
 */
export const notifyCollaboratorReportSubmittedForReview = (job, transport = defaultTransport) => {
  if (process.env.SEND_NOTIFICATIONS !== 'true') return null;

  const { report, collaborator, isResubmission = false } = job.data;
  const { id, displayId } = report;
  logger.debug(
    `MAILER: Attempting to notify ${collaborator.email} that report ${displayId} was submitted for approval`
  );

  const reportPath = `${process.env.TTA_SMART_HUB_URI}/activity-reports/${id}`;
  return sendIfEnabled([collaborator.email], (toEmails) => {
    logger.debug(
      `MAILER: Notifying ${collaborator.email} that report ${displayId} was submitted for approval`
    );
    return createEmailSender(transport).send({
      template: path.resolve(emailTemplatePath, 'collaborator_report_submitted_for_review'),
      message: { to: toEmails },
      locals: { reportPath, displayId, isResubmission },
    });
  });
};

/**
 * Process function for monitoringDetailsAdded jobs added to the notification queue.
 * Emails a TTAC/ECM/GSM user that a monitoring report for a recipient in their home region
 * is available (TTAHUB-6004). One job per user per recipient/report.
 */
export const notifyMonitoringDetailsAdded = (job, transport = defaultTransport) => {
  if (process.env.SEND_NOTIFICATIONS !== 'true') return null;

  const { user, recipientName, recipientId, regionId } = job.data;
  logger.debug(
    `MAILER: Attempting to notify user ${user.id} of a monitoring report for recipient ${recipientId}`
  );

  const monitoringPath = `${process.env.TTA_SMART_HUB_URI}/recipient-tta-records/${recipientId}/region/${regionId}/monitoring`;
  return sendIfEnabled([user.email], (toEmails) => {
    logger.debug(
      `MAILER: Notifying user ${user.id} of a monitoring report for recipient ${recipientId}`
    );
    return createEmailSender(transport).send({
      template: path.resolve(emailTemplatePath, 'monitoring_details_added'),
      message: { to: toEmails },
      locals: { recipientName, monitoringPath },
    });
  });
};

/**
 * Enqueues one monitoringDetailsAdded email per user for a newly delivered monitoring report.
 * Callers filter users to those whose setting is "immediately".
 * @param {{ deliveredReviewId: number, recipientId: number, recipientName: string,
 *   regionId: number }} delivery
 * @param {{ id: number, name: string, email: string }[]} users
 * @returns {Promise<unknown[]>} Resolves once every job is in the queue, and rejects if any
 * could not be added.
 */
export const monitoringDetailsAddedNotification = (delivery, users) => {
  const { deliveredReviewId, recipientId, recipientName, regionId } = delivery;
  return Promise.all(
    users.map(({ id, name, email }) =>
      enqueueNotification(EMAIL_ACTIONS.MONITORING_DETAILS_ADDED, {
        // `report` is what the queue's completed/failed logging reads
        report: { id: deliveredReviewId, displayId: `monitoring report for ${recipientName}` },
        user: { id, name, email },
        recipientId,
        recipientName,
        regionId,
      })
    )
  );
};

export const collaboratorReportSubmittedForReviewNotification = (
  report,
  collaborators,
  isResubmission = false
) => {
  collaborators.forEach((collaborator) => {
    enqueueNotification(EMAIL_ACTIONS.COLLABORATOR_REPORT_SUBMITTED_FOR_REVIEW, {
      report,
      collaborator: collaborator.user,
      isResubmission,
    });
  });
};

/**
 * Process function for creatorReportSubmittedForReview jobs added to notification queue.
 * Sends email to the report creator when a collaborator submits the report for approval.
 */
export const notifyCreatorReportSubmittedForReview = (job, transport = defaultTransport) => {
  if (process.env.SEND_NOTIFICATIONS !== 'true') return null;

  const { report, creator, isResubmission = false } = job.data;
  const { id, displayId } = report;
  logger.debug(
    `MAILER: Attempting to notify ${creator.email} that report ${displayId} was submitted for approval`
  );

  const reportPath = `${process.env.TTA_SMART_HUB_URI}/activity-reports/${id}`;
  return sendIfEnabled([creator.email], (toEmails) => {
    logger.debug(
      `MAILER: Notifying ${creator.email} that report ${displayId} was submitted for approval`
    );
    return createEmailSender(transport).send({
      template: path.resolve(emailTemplatePath, 'creator_report_submitted_for_review'),
      message: { to: toEmails },
      locals: { reportPath, displayId, isResubmission },
    });
  });
};

export const creatorReportSubmittedForReviewNotification = (
  report,
  creator,
  isResubmission = false
) => {
  enqueueNotification(EMAIL_ACTIONS.CREATOR_REPORT_SUBMITTED_FOR_REVIEW, {
    report,
    creator,
    isResubmission,
  });
};

export const collaboratorAssignedNotification = (report, newCollaborators) => {
  // Each collaborator will get an individual notification
  newCollaborators.forEach((collaborator) => {
    enqueueNotification(EMAIL_ACTIONS.COLLABORATOR_ADDED, {
      report,
      newCollaborator: collaborator.user,
    });
  });
};

export const approverAssignedNotification = (report, newApprovers, isResubmission = false) => {
  // Each approver will get an individual notification
  newApprovers.forEach((approver) => {
    enqueueNotification(EMAIL_ACTIONS.SUBMITTED, {
      report,
      newApprover: approver,
      isResubmission,
    });
  });
};

export const reportApprovedNotification = (
  report,
  authorWithSetting,
  collabsWithSettings,
  approverName
) => {
  enqueueNotification(EMAIL_ACTIONS.APPROVED, {
    report,
    authorWithSetting,
    collabsWithSettings,
    approverName,
  });
};

/**
 * Notifies the report's other approvers, by email, that an approver approved the report.
 * @param {ActivityReport} report
 * @param {User[]} approversWithSettings The other approvers opted into immediate emails.
 * @param {string} approverName The name of the approver who just approved.
 */
export const approverReportApprovedNotification = (report, approversWithSettings, approverName) => {
  enqueueNotification(EMAIL_ACTIONS.APPROVER_APPROVED, {
    report,
    approversWithSettings,
    approverName,
  });
};

/**
 * @param {ActivityReport} report
 * @param {User[]} programSpecialists
 *  @param {Array<{ id: number, name: string }>} recipients
 */
export const programSpecialistRecipientReportApprovedNotification = (
  report,
  programSpecialists,
  recipients
) => {
  enqueueNotification(EMAIL_ACTIONS.RECIPIENT_REPORT_APPROVED, {
    report,
    programSpecialists,
    recipients,
  });
};

export const sendTrainingReportNotification = async (job, transport = defaultTransport) => {
  // Set these inside the function to allow easier testing
  const { SEND_NOTIFICATIONS, CI } = process.env;
  const { data } = job;

  const { emailTo, templatePath, debugMessage } = data;

  const toEmails = filterAndDeduplicateEmails([emailTo]);

  if (!toEmails || toEmails.length === 0) {
    logger.info(
      `Did not send ${job.name} notification for ${job.data.report.displayId || job.data.report.id} preferences are not set or marked as "no-send"`
    );
    return null;
  }

  logger.debug(debugMessage);

  if (SEND_NOTIFICATIONS === 'true' && !CI) {
    return createEmailSender(transport).send({
      template: path.resolve(emailTemplatePath, templatePath),
      message: {
        to: toEmails,
      },
      locals: data,
    });
  }
  return Promise.resolve(null);
};

/**
 * @param {db.models.EventReportPilot.dataValues} event
 * @param {number} sessionId
 */
export const trSessionCreated = async (event, sessionId) => {
  if (process.env.CI) return;
  try {
    if (!event.pocIds || !event.pocIds.length) {
      auditLogger.warn(`MAILER: No POCs found for TR ${event.id}`);
    }

    const { eventId } = event;
    const eId = eventId;
    const reportPath = `${process.env.TTA_SMART_HUB_URI}/training-report/${eId}/session/${sessionId}`;

    await Promise.all(
      event.pocIds.map(async (id) => {
        const user = await userById(id, true);
        const emailTo = filterAndDeduplicateEmails([user.email]);

        if (emailTo.length === 0) {
          logger.info(
            `Did not send tr session created notification for ${eId} preferences are not set or marked as "no-send"`
          );
          return null;
        }

        const data = {
          displayId: eventId,
          reportPath,
          emailTo,
          debugMessage: `MAILER: Notifying ${user.email} that a session was created for TR ${event.id}`,
          templatePath: 'tr_session_created',
          report: {
            ...event,
            displayId: eventId,
          },
          ...referenceData(),
        };

        return notificationQueue.add(EMAIL_ACTIONS.TRAINING_REPORT_SESSION_CREATED, data);
      })
    );
  } catch (err) {
    auditLogger.error(err);
  }
};

/**
 * Notifies the session approver that a TR session was submitted for their approval,
 * provided they have opted in to receiving this email immediately.
 *
 * @param {EventShape} event
 * @param {SessionReportShape} session
 */
export const trSessionSubmittedForApproval = async (event, session) => {
  if (process.env.CI) return;
  try {
    const { approverId } = session;
    if (!approverId) return;

    const setting = await userSettingOverridesById(
      approverId,
      EMAIL_ACTIONS.SESSION_REVIEW_REQUESTED_TRAINING_REPORT
    );
    if (!setting || setting.value !== USER_SETTINGS.EMAIL.VALUES.IMMEDIATELY) return;

    const approver = await userById(approverId, true);
    if (!approver) {
      throw new Error(
        `Unable to notify approver ${approverId} that session ${session.id} was submitted, a user with that ID does not exist`
      );
    }

    const { eventId } = event;
    const emailTo = filterAndDeduplicateEmails([approver.email]);

    if (emailTo.length === 0) {
      logger.info(
        `Did not send tr session submitted notification for ${eventId} preferences are not set or marked as "no-send"`
      );
      return;
    }

    const data = {
      displayId: eventId,
      eventName: event.data?.eventName,
      sessionName: session.data.sessionName,
      reportPath: `${process.env.TTA_SMART_HUB_URI}/training-report/${eventId}/session/${session.id}`,
      emailTo,
      debugMessage: `MAILER: Notifying ${approver.email} that session ${session.id} for TR ${event.id} was submitted for approval`,
      templatePath: 'tr_session_submitted',
      isApprover: true,
      report: {
        displayId: eventId,
      },
      ...referenceData(),
    };

    await notificationQueue.add(EMAIL_ACTIONS.TRAINING_REPORT_SESSION_SUBMITTED, data);
  } catch (err) {
    auditLogger.error(err);
  }
};

/**
 * Notifies each event collaborator (except the owner) that a TR session was submitted for
 * approval, provided they have opted in to receiving this email immediately. Callers are
 * responsible for only invoking this on a first submission; resubmissions are TR-5d.
 *
 * @param {EventShape} event
 * @param {SessionReportShape} session
 */
export const trSessionSubmittedToCollaborators = async (event, session) => {
  if (process.env.CI) return;
  try {
    const { eventId, ownerId } = event;
    const collaboratorIds = [...new Set(event.collaboratorIds ?? [])].filter(
      (collaboratorId) => collaboratorId !== ownerId
    );

    await Promise.all(
      collaboratorIds.map(async (collaboratorId) => {
        const setting = await userSettingOverridesById(
          collaboratorId,
          EMAIL_ACTIONS.SESSION_SUBMITTED_COLLABORATOR_TRAINING_REPORT
        );
        if (!setting || setting.value !== USER_SETTINGS.EMAIL.VALUES.IMMEDIATELY) return null;

        const collaborator = await userById(collaboratorId, true);
        if (!collaborator) return null;

        const emailTo = filterAndDeduplicateEmails([collaborator.email]);
        if (emailTo.length === 0) {
          logger.info(
            `Did not send tr session submitted collaborator notification for ${eventId} preferences are not set or marked as "no-send"`
          );
          return null;
        }

        const data = {
          displayId: eventId,
          eventName: event.data?.eventName,
          sessionName: session.data.sessionName,
          reportPath: `${process.env.TTA_SMART_HUB_URI}/training-report/view/${eventId}`,
          emailTo,
          debugMessage: `MAILER: Notifying ${collaborator.email} that session ${session.id} for TR ${event.id} was submitted for approval`,
          templatePath: 'tr_session_submitted',
          report: {
            displayId: eventId,
          },
          ...referenceData(),
        };

        return notificationQueue.add(EMAIL_ACTIONS.TRAINING_REPORT_SESSION_SUBMITTED, data);
      })
    );
  } catch (err) {
    auditLogger.error(err);
  }
};

/**
 * Queues one "revised session submitted" email (tr_session_resubmitted), provided the user chose
 * to receive it immediately. These settings default to "never", so emails are opt-in.
 * @param {EventShape} event
 * @param {SessionReportShape} session
 * @param {number} userId
 * @param {{ settingKey: string, reportPath: string, isApprover: boolean }} options
 */
const queueSessionResubmitted = async (event, session, userId, options) => {
  const { settingKey, reportPath, isApprover } = options;
  const setting = await userSettingOverridesById(userId, settingKey);
  if (setting?.value !== USER_SETTINGS.EMAIL.VALUES.IMMEDIATELY) return null;

  const user = await userById(userId, true);
  if (!user) return null;

  const { eventId } = event;
  const emailTo = filterAndDeduplicateEmails([user.email]);
  if (emailTo.length === 0) {
    logger.info(
      `Did not send tr session resubmitted notification for ${eventId} preferences are not set or marked as "no-send"`
    );
    return null;
  }

  return notificationQueue.add(EMAIL_ACTIONS.TRAINING_REPORT_SESSION_SUBMITTED, {
    displayId: eventId,
    eventName: event.data?.eventName,
    sessionName: session.data.sessionName,
    isApprover,
    reportPath: `${process.env.TTA_SMART_HUB_URI}${reportPath}`,
    emailTo,
    debugMessage: `MAILER: Notifying ${user.email} that session ${session.id} for TR ${event.id} was resubmitted for approval`,
    templatePath: 'tr_session_resubmitted',
    report: {
      displayId: eventId,
    },
    ...referenceData(),
  });
};

/**
 * Emails everyone who is told that a TR session was resubmitted, provided they opted in: the
 * approver (TR-5b), Event Collaborators (TR-5d), and the Event Creator and Regional points of
 * contact when a collaborator resubmitted it (TR-6d). Approvers who chose a digest get the
 * resubmission in TR-21, the same as a first submission.
 *
 * @param {EventShape} event
 * @param {SessionReportShape} session
 * @param {number} [actorId] The user who resubmitted the session, who isn't emailed.
 */
export const trSessionResubmitted = async (event, session, actorId) => {
  if (process.env.CI) return;
  try {
    const { approverId } = session;
    const { collaboratorIds, creatorAndPocIds } = getSessionResubmittedRecipientIds(
      event,
      actorId,
      approverId
    );

    await Promise.all([
      approverId &&
        queueSessionResubmitted(event, session, approverId, {
          settingKey: EMAIL_ACTIONS.SESSION_REVIEW_REQUESTED_TRAINING_REPORT,
          reportPath: `/training-report/${event.eventId}/session/${session.id}`,
          isApprover: true,
        }),
      ...[...collaboratorIds, ...creatorAndPocIds].map((userId) =>
        queueSessionResubmitted(event, session, userId, {
          settingKey: EMAIL_ACTIONS.SESSION_SUBMITTED_COLLABORATOR_TRAINING_REPORT,
          // the session form sends everyone but the approver here once a session is submitted
          reportPath: `/training-report/view/${event.eventId}`,
          isApprover: false,
        })
      ),
    ]);
  } catch (err) {
    auditLogger.error(err);
  }
};

/**
 * Whether the user opted in to receiving "session changes requested" emails immediately.
 * Digest subscribers are covered by TRAINING_REPORT_SESSION_NEEDS_ACTION_DIGEST (TR-22).
 * @param {number} userId
 */
const wantsSessionChangesRequestedNow = async (userId) => {
  const setting = await userSettingOverridesById(
    userId,
    EMAIL_ACTIONS.SESSION_CHANGES_REQUESTED_TRAINING_REPORT
  );
  return setting?.value === USER_SETTINGS.EMAIL.VALUES.IMMEDIATELY;
};

/**
 * The approver's name, shown in the "session changes requested" email.
 * @param {SessionReportShape} session
 */
const sessionApproverName = async (session) => {
  if (!session.approverId) return undefined;
  const approver = await userById(session.approverId);
  return approver?.fullName || approver?.name;
};

/**
 * Queues one "session changes requested" email (tr_session_changes_requested).
 * @param {EventShape} event
 * @param {SessionReportShape} session
 * @param {{ email: string }} recipient
 * @param {string | undefined} approverName
 */
const queueSessionChangesRequested = (event, session, recipient, approverName) => {
  const { eventId } = event;
  const emailTo = filterAndDeduplicateEmails([recipient.email]);

  if (emailTo.length === 0) {
    logger.info(
      `Did not send tr session changes requested notification for ${eventId} preferences are not set or marked as "no-send"`
    );
    return null;
  }

  const data = {
    displayId: eventId,
    eventName: event.data?.eventName,
    sessionName: session.data.sessionName,
    approverName,
    comments: session.data.managerNotes,
    reportPath: `${process.env.TTA_SMART_HUB_URI}/training-report/${eventId}/session/${session.id}`,
    emailTo,
    debugMessage: `MAILER: Notifying ${recipient.email} that changes were requested on session ${session.id} for TR ${event.id}`,
    templatePath: 'tr_session_changes_requested',
    report: {
      displayId: eventId,
    },
    ...referenceData(),
  };

  return notificationQueue.add(EMAIL_ACTIONS.TRAINING_REPORT_SESSION_NEEDS_ACTION, data);
};

/**
 * Notifies the event creator (owner) that the approver requested changes to a TR session
 * (TR-4b), provided they have opted in to receiving this email immediately.
 *
 * @param {EventShape} event
 * @param {SessionReportShape} session
 */
export const trSessionChangesRequested = async (event, session) => {
  if (process.env.CI) return;
  try {
    const { ownerId } = event;

    if (!(await wantsSessionChangesRequestedNow(ownerId))) return;

    const [owner, approverName] = await Promise.all([
      userById(ownerId, true),
      sessionApproverName(session),
    ]);
    if (!owner) {
      throw new Error(
        `Unable to notify owner ${ownerId} that changes were requested on session ${session.id}, a user with that ID does not exist`
      );
    }

    await queueSessionChangesRequested(event, session, owner, approverName);
  } catch (err) {
    auditLogger.error(err);
  }
};

/**
 * Emails each of the given users who opted in to receiving "session changes requested" emails
 * immediately. Users who no longer exist are skipped.
 *
 * @param {EventShape} event
 * @param {SessionReportShape} session
 * @param {number[]} userIds
 */
const trSessionChangesRequestedToUsers = async (event, session, userIds) => {
  const optedIn = (
    await Promise.all(
      userIds.map(async (userId) =>
        (await wantsSessionChangesRequestedNow(userId)) ? userId : null
      )
    )
  ).filter(Boolean);

  if (!optedIn.length) return;

  const approverName = await sessionApproverName(session);

  await Promise.all(
    optedIn.map(async (userId) => {
      const user = await userById(userId, true);
      if (!user) return null;
      return queueSessionChangesRequested(event, session, user, approverName);
    })
  );
};

/**
 * Notifies each Event Collaborator (except the owner, who gets TR-4b) that the approver
 * requested changes to a TR session (TR-4d), provided they have opted in to receiving this
 * email immediately.
 *
 * @param {EventShape} event
 * @param {SessionReportShape} session
 */
export const trSessionChangesRequestedToCollaborators = async (event, session) => {
  if (process.env.CI) return;
  try {
    const collaboratorIds = [...new Set(event.collaboratorIds ?? [])].filter(
      (collaboratorId) => collaboratorId !== event.ownerId
    );
    await trSessionChangesRequestedToUsers(event, session, collaboratorIds);
  } catch (err) {
    auditLogger.error(err);
  }
};

/**
 * Notifies each Regional point of contact that the approver requested changes to a TR session
 * (TR-4f), provided they have opted in to receiving this email immediately. Only Regional PD
 * events with National Centers have POCs, and POCs who are also the owner or a collaborator are
 * skipped, since they get TR-4b or TR-4d (see `getSessionNeedsActionPocIds`).
 *
 * @param {EventShape} event
 * @param {SessionReportShape} session
 */
export const trSessionChangesRequestedToPocs = async (event, session) => {
  if (process.env.CI) return;
  try {
    await trSessionChangesRequestedToUsers(event, session, getSessionNeedsActionPocIds(event));
  } catch (err) {
    auditLogger.error(err);
  }
};

/**
 *
 * @param {db.models.EventReportPilot.dataValues} report
 * @param {number} newCollaboratorId
 */
export const trCollaboratorAdded = async (report, newCollaboratorId) => {
  if (process.env.CI) return;
  try {
    // Digest subscribers are covered by TRAINING_REPORT_COLLABORATOR_ADDED_DIGEST.
    const setting = await userSettingOverridesById(
      newCollaboratorId,
      EMAIL_ACTIONS.ADDED_AS_COLLABORATOR_TRAINING_REPORT
    );
    if (!setting || setting.value !== USER_SETTINGS.EMAIL.VALUES.IMMEDIATELY) return;

    const collaborator = await userById(newCollaboratorId, true);
    if (!collaborator) {
      throw new Error(
        `Unable to notify user with ID ${newCollaboratorId} that they were added as a collaborator to TR ${report.id}, a user with that ID does not exist`
      );
    }

    const { eventId } = report;
    const eId = eventId;
    const reportPath = `${process.env.TTA_SMART_HUB_URI}/training-report/view/${eId}`;

    const emailTo = filterAndDeduplicateEmails([collaborator.email]);

    if (!emailTo || emailTo.length === 0) {
      logger.info(
        `Did not send tr collaborator added notification for ${eId} preferences are not set or marked as "no-send"`
      );
      return;
    }

    const data = {
      displayId: eventId,
      eventName: report.data?.eventName,
      user: collaborator,
      reportPath,
      emailTo,
      report: {
        displayId: eventId,
      },
      templatePath: 'tr_collaborator_added',
      debugMessage: `MAILER: Notifying ${collaborator.email} that they were added as a collaborator to TR ${report.id}`,
      ...referenceData(),
    };

    notificationQueue.add(EMAIL_ACTIONS.TRAINING_REPORT_COLLABORATOR_ADDED, data);
  } catch (err) {
    auditLogger.error(err);
  }
};

/**
 * Notifies each newly added Regional point of contact on a TR (TR-1b), provided they have
 * opted in to receiving this email immediately. Callers pass only the new POCs (see
 * `getNewPocIds`).
 *
 * @param {{ id: number, eventId: string, data?: { eventName?: string } }} event
 * @param {number[]} newPocIds
 */
export const trPocAdded = async (event, newPocIds) => {
  if (process.env.CI) return;
  try {
    const { eventId } = event;

    await Promise.all(
      newPocIds.map(async (pocId) => {
        const setting = await userSettingOverridesById(
          pocId,
          EMAIL_ACTIONS.ADDED_AS_POC_TRAINING_REPORT
        );
        if (!setting || setting.value !== USER_SETTINGS.EMAIL.VALUES.IMMEDIATELY) return null;

        const poc = await userById(pocId, true);
        if (!poc) return null;

        const emailTo = filterAndDeduplicateEmails([poc.email]);
        if (emailTo.length === 0) {
          logger.info(
            `Did not send tr poc added notification for ${eventId} preferences are not set or marked as "no-send"`
          );
          return null;
        }

        const data = {
          displayId: eventId,
          eventName: event.data?.eventName,
          reportPath: `${process.env.TTA_SMART_HUB_URI}/training-report/view/${eventId}`,
          emailTo,
          debugMessage: `MAILER: Notifying ${poc.email} that they were added as a POC to TR ${event.id}`,
          templatePath: 'tr_poc_added',
          report: {
            displayId: eventId,
          },
          ...referenceData(),
        };

        return notificationQueue.add(EMAIL_ACTIONS.TRAINING_REPORT_POC_ADDED, data);
      })
    );
  } catch (err) {
    auditLogger.error(err);
  }
};

/**
 * Notifies the Event Creator (owner) that a new Training Report was imported into the TTA Hub
 * (TR-28b), provided they have opted in to receiving this email immediately. Digest
 * subscribers are covered by TRAINING_REPORT_EVENT_IMPORTED_DIGEST (TR-28c).
 *
 * @param {{ id: number, eventId: string, data?: { eventName?: string } }} report
 * @param {number} ownerId
 */
export const trOwnerAdded = async (report, ownerId) => {
  if (process.env.CI) return;
  try {
    const { eventId } = report;
    if (!eventId) {
      throw new Error(
        `Missing eventId for trOwnerAdded notification on TR ${report?.id || 'unknown'}`
      );
    }

    const setting = await userSettingOverridesById(
      ownerId,
      EMAIL_ACTIONS.EVENT_IMPORTED_TRAINING_REPORT
    );
    if (!setting || setting.value !== USER_SETTINGS.EMAIL.VALUES.IMMEDIATELY) return;

    const owner = await userById(ownerId, true);
    if (!owner) {
      throw new Error(
        `Unable to notify owner ${ownerId} that TR ${report.id} was imported, a user with that ID does not exist`
      );
    }

    const emailTo = filterAndDeduplicateEmails([owner.email]);
    if (emailTo.length === 0) {
      logger.info(
        `Did not send tr event imported notification for ${eventId} preferences are not set or marked as "no-send"`
      );
      return;
    }

    const reportPath = `${process.env.TTA_SMART_HUB_URI}/training-report/${eventId}/event-summary`;
    const data = {
      displayId: eventId,
      eventName: report.data?.eventName,
      reportPath,
      report: {
        displayId: eventId,
      },
      emailTo,
      debugMessage: `MAILER: Notifying ${owner.email} that they were added as an owner to TR ${report.id}`,
      templatePath: 'tr_event_imported',
      ...referenceData(),
    };

    notificationQueue.add(EMAIL_ACTIONS.TRAINING_REPORT_EVENT_IMPORTED, data);
  } catch (err) {
    auditLogger.error(err);
  }
};

/**
 *
 * @param {db.models.EventReportPilot.dataValues} report
 * @param {number} newCollaboratorId
 */
export const trEventComplete = async (event) => {
  if (process.env.CI) return;
  try {
    const userIds = uniq([...event.collaboratorIds, ...event.pocIds]).filter(
      (id) => id && id !== event.ownerId
    );

    const { eventId } = event;
    const eId = eventId;
    const reportPath = `${process.env.TTA_SMART_HUB_URI}/training-report/view/${eId}`;

    const emails = await Promise.all(
      userIds.map(async (id) => {
        const user = await userById(id, true);
        if (!user) return null;
        return user.email;
      })
    );

    const emailTo = filterAndDeduplicateEmails(emails.filter((email) => email));

    if (!emailTo || emailTo.length === 0) {
      logger.info(
        `Did not send tr event complete notification for ${eId} preferences are not set or marked as "no-send"`
      );
      return;
    }

    const data = {
      displayId: eventId,
      emailTo,
      reportPath,
      report: {
        displayId: eventId,
      },
      debugMessage: `MAILER: Notifying ${emailTo.join(', ')} that TR ${event.id} is complete`,
      templatePath: 'tr_event_complete',
      ...referenceData(),
    };

    notificationQueue.add(EMAIL_ACTIONS.TRAINING_REPORT_EVENT_COMPLETED, data);
  } catch (err) {
    auditLogger.error(err);
  }
};

export const changesRequestedNotification = (
  report,
  approver,
  authorWithSetting,
  collabsWithSettings,
  approversWithSettings
) => {
  enqueueNotification(EMAIL_ACTIONS.NEEDS_ACTION, {
    report,
    approver,
    authorWithSetting,
    collabsWithSettings,
    approversWithSettings,
  });
};

// Digest reports link to the AR by id unless the DIGEST_CONFIG entry gives a reportLink
const activityReportDigestLink = (report) => `/activity-reports/${report.id}`;
const trainingReportDigestLink = (report) => `/training-report/view/${report.displayId}`;
const sessionDigestLink = (session) => `/training-report/${session.eventId}/session/${session.id}`;
const eventSummaryDigestLink = (report) => `/training-report/${report.displayId}/event-summary`;
const monitoringDigestLink = (report) =>
  `/recipient-tta-records/${report.id}/region/${report.regionId}/monitoring`;

// Registry: add one entry per digest type. The cron layer iterates this.
export const DIGEST_CONFIG = {
  [EMAIL_ACTIONS.COLLABORATOR_DIGEST]: {
    settingKey: USER_SETTINGS.EMAIL.KEYS.COLLABORATOR_ADDED,
    reportFetcher: activityReportsWhereCollaboratorByDate,
    actionType: EMAIL_ACTIONS.COLLABORATOR_DIGEST,
    logKey: 'CollaboratorDigest',
  },
  [EMAIL_ACTIONS.NEEDS_ACTION_DIGEST]: {
    settingKey: USER_SETTINGS.EMAIL.KEYS.CHANGE_REQUESTED,
    reportFetcher: activityReportsChangesRequestedByDate,
    actionType: EMAIL_ACTIONS.NEEDS_ACTION_DIGEST,
    logKey: 'ChangesRequestedDigest',
  },
  [EMAIL_ACTIONS.SUBMITTED_DIGEST]: {
    settingKey: USER_SETTINGS.EMAIL.KEYS.SUBMITTED_FOR_REVIEW,
    reportFetcher: activityReportsSubmittedByDate,
    actionType: EMAIL_ACTIONS.SUBMITTED_DIGEST,
    logKey: 'SubmittedDigest',
  },
  [EMAIL_ACTIONS.APPROVED_DIGEST]: {
    settingKey: USER_SETTINGS.EMAIL.KEYS.APPROVAL,
    reportFetcher: activityReportsApprovedByDate,
    actionType: EMAIL_ACTIONS.APPROVED_DIGEST,
    logKey: 'ApprovedDigest',
  },
  [EMAIL_ACTIONS.COLLABORATOR_REPORT_SUBMITTED_FOR_REVIEW_DIGEST]: {
    settingKey: EMAIL_ACTIONS.COLLABORATOR_REPORT_SUBMITTED_FOR_REVIEW,
    reportFetcher: activityReportsSubmittedWhereCollaboratorByDate,
    actionType: EMAIL_ACTIONS.COLLABORATOR_REPORT_SUBMITTED_FOR_REVIEW_DIGEST,
    logKey: 'CollaboratorReportSubmittedForReviewDigest',
  },
  [EMAIL_ACTIONS.CREATOR_REPORT_SUBMITTED_FOR_REVIEW_DIGEST]: {
    settingKey: EMAIL_ACTIONS.CREATOR_REPORT_SUBMITTED_FOR_REVIEW,
    reportFetcher: activityReportsSubmittedWhereCreatorByDate,
    actionType: EMAIL_ACTIONS.CREATOR_REPORT_SUBMITTED_FOR_REVIEW_DIGEST,
    logKey: 'CreatorReportSubmittedForReviewDigest',
  },
  [EMAIL_ACTIONS.TRAINING_REPORT_POC_ADDED_DIGEST]: {
    settingKey: EMAIL_ACTIONS.ADDED_AS_POC_TRAINING_REPORT,
    reportFetcher: trainingReportsWherePocByDate,
    actionType: EMAIL_ACTIONS.TRAINING_REPORT_POC_ADDED_DIGEST,
    logKey: 'TrainingReportPocAddedDigest',
    reportLink: trainingReportDigestLink,
  },
  [EMAIL_ACTIONS.TRAINING_REPORT_COLLABORATOR_ADDED_DIGEST]: {
    settingKey: EMAIL_ACTIONS.ADDED_AS_COLLABORATOR_TRAINING_REPORT,
    reportFetcher: trainingReportsWhereCollaboratorByDate,
    actionType: EMAIL_ACTIONS.TRAINING_REPORT_COLLABORATOR_ADDED_DIGEST,
    logKey: 'TrainingReportCollaboratorAddedDigest',
    reportLink: trainingReportDigestLink,
  },
  [EMAIL_ACTIONS.TRAINING_REPORT_SESSION_SUBMITTED_DIGEST]: {
    settingKey: EMAIL_ACTIONS.SESSION_REVIEW_REQUESTED_TRAINING_REPORT,
    reportFetcher: trainingReportsWhereSessionSubmittedByDate,
    actionType: EMAIL_ACTIONS.TRAINING_REPORT_SESSION_SUBMITTED_DIGEST,
    logKey: 'TrainingReportSessionSubmittedDigest',
    reportLink: sessionDigestLink,
  },
  // TR-22: sessions with changes requested on TRs the user created, collaborates on or is a
  // Regional point of contact for, each linking to the session form
  [EMAIL_ACTIONS.TRAINING_REPORT_SESSION_NEEDS_ACTION_DIGEST]: {
    settingKey: EMAIL_ACTIONS.SESSION_CHANGES_REQUESTED_TRAINING_REPORT,
    reportFetcher: trainingReportsWhereSessionNeedsActionByDate,
    actionType: EMAIL_ACTIONS.TRAINING_REPORT_SESSION_NEEDS_ACTION_DIGEST,
    logKey: 'TrainingReportSessionNeedsActionDigest',
    reportLink: sessionDigestLink,
  },
  // TR-28c: Training Reports imported where the user is the Event Creator
  [EMAIL_ACTIONS.TRAINING_REPORT_EVENT_IMPORTED_DIGEST]: {
    settingKey: EMAIL_ACTIONS.EVENT_IMPORTED_TRAINING_REPORT,
    reportFetcher: trainingReportsImportedByDate,
    actionType: EMAIL_ACTIONS.TRAINING_REPORT_EVENT_IMPORTED_DIGEST,
    logKey: 'TrainingReportEventImportedDigest',
    reportLink: eventSummaryDigestLink,
  },
  // Misc-6a (TTAHUB-6062): `reports` are recipients with new monitoring reports in the
  // user's home region, each linking to the recipient's monitoring tab. Not sent when empty.
  [EMAIL_ACTIONS.MONITORING_DETAILS_ADDED_DIGEST]: {
    settingKey: EMAIL_ACTIONS.MONITORING_DETAILS_ADDED,
    reportFetcher: monitoringReportsDeliveredInRegionByDate,
    actionType: EMAIL_ACTIONS.MONITORING_DETAILS_ADDED_DIGEST,
    logKey: 'MonitoringDetailsAddedDigest',
    reportLink: monitoringDigestLink,
    skipEmpty: true,
  },
};

export async function digestForSetting({
  settingKey,
  reportFetcher,
  actionType,
  logKey,
  freq,
  subjectFreq,
  skipEmpty = false,
}) {
  const date = frequencyToInterval(freq);
  logger.info(`MAILER: Starting ${logKey} with freq ${freq}`);
  try {
    if (!date) {
      throw new Error('date is null');
    }
    const users = await usersWithSetting(settingKey, [freq]);
    const records = users.map(async (user) => {
      const reports = await reportFetcher(user.id, date, freq);
      if (skipEmpty && !reports.length) {
        return null;
      }
      const data = {
        user,
        reports,
        type: actionType,
        freq,
        subjectFreq,
        ...referenceData(),
      };
      await notificationQueue.add(actionType, data);
      return data;
    });
    // await so a failed enqueue is logged below and the caller never counts it as queued
    return (await Promise.all(records)).filter(Boolean);
  } catch (err) {
    logger.info(`MAILER: ${logKey} with key ${settingKey} freq ${freq} error ${err}`);
    throw err;
  }
}

/**
 * Finds users that are subscribed to the collaborator digest.
 * For each user it retrieves the relevant report ids based on the timeframe.
 *
 * @param {String} freq - frequency of the collaborator digests (daily/weekly/monthly)
 *
 */
export async function collaboratorDigest(freq, subjectFreq) {
  return digestForSetting({
    ...DIGEST_CONFIG[EMAIL_ACTIONS.COLLABORATOR_DIGEST],
    freq,
    subjectFreq,
  });
}

/**
 * Finds users that are subscribed to the needs action digest.
 * For each user it retrieves the relevant report ids based on the timeframe.
 *
 * @param {String} freq - frequency of the needs action digests (daily/weekly/monthly)
 *
 */
export async function changesRequestedDigest(freq, subjectFreq) {
  return digestForSetting({
    ...DIGEST_CONFIG[EMAIL_ACTIONS.NEEDS_ACTION_DIGEST],
    freq,
    subjectFreq,
  });
}

/**
 * Finds users that are subscribed to the submitted digest.
 * For each user it retrieves the relevant report ids based on the timeframe.
 *
 * @param {String} freq - frequency of the submitted digests (daily/weekly/monthly)
 *
 */
export async function submittedDigest(freq, subjectFreq) {
  return digestForSetting({ ...DIGEST_CONFIG[EMAIL_ACTIONS.SUBMITTED_DIGEST], freq, subjectFreq });
}

/**
 * Finds users that are subscribed to the approved digest.
 * For each user it retrieves the relevant report ids based on the timeframe.
 *
 * @param {String} freq - frequency of the approved digests (daily/weekly/monthly)
 *
 */
export async function approvedDigest(freq, subjectFreq) {
  return digestForSetting({ ...DIGEST_CONFIG[EMAIL_ACTIONS.APPROVED_DIGEST], freq, subjectFreq });
}

/**
 * Finds users subscribed to the collaborator-report-submitted-for-review digest.
 * For each user retrieves reports where they are a collaborator and the report
 * was submitted for approval within the given timeframe.
 *
 * @param {String} freq - frequency of the digests (daily/weekly/monthly)
 *
 */
export async function collaboratorReportSubmittedForReviewDigest(freq, subjectFreq) {
  return digestForSetting({
    ...DIGEST_CONFIG[EMAIL_ACTIONS.COLLABORATOR_REPORT_SUBMITTED_FOR_REVIEW_DIGEST],
    freq,
    subjectFreq,
  });
}

/**
 * Finds users subscribed to the creator-report-submitted-for-review digest.
 * For each user retrieves reports where they are the creator and a collaborator
 * (not the creator) submitted the report for approval within the given timeframe.
 *
 * @param {String} freq - frequency of the digests (daily/weekly/monthly)
 *
 */
export async function creatorReportSubmittedForReviewDigest(freq, subjectFreq) {
  return digestForSetting({
    ...DIGEST_CONFIG[EMAIL_ACTIONS.CREATOR_REPORT_SUBMITTED_FOR_REVIEW_DIGEST],
    freq,
    subjectFreq,
  });
}

export async function recipientApprovedDigest(freq, subjectFreq) {
  const date = frequencyToInterval(freq);
  logger.info(`MAILER: Starting RecipientApprovedDigest with freq ${freq}`);
  try {
    if (!date) {
      throw new Error('date is null');
    }

    // Get all reports approved by date.
    const reports = await activityReportsApprovedByDate(null, date);
    const reportIds = reports.map((r) => r.id);

    // Get the program specialist for each approved report's grants.
    // FIXME: TTAHUB-1253
    const rows = await sequelize.query(
      `
      SELECT DISTINCT u.id AS "userId", a.id AS "reportId"
      FROM "ActivityReports" a
      JOIN "ActivityRecipients" ar
      ON a.id = ar."activityReportId"
      JOIN "Grants" gr
      ON ar."grantId" = gr.id
      JOIN "Users" u
      ON LOWER(gr."programSpecialistEmail") = LOWER(u.email)
      WHERE a.id in (${reportIds.join(',') || null})
    `,
      { type: QueryTypes.SELECT }
    );

    // Each specialist only receives reports on their own recipients' grants.
    const reportIdsByUser = new Map();
    rows.forEach(({ userId, reportId }) => {
      if (!reportIdsByUser.has(userId)) reportIdsByUser.set(userId, new Set());
      reportIdsByUser.get(userId).add(reportId);
    });

    // Filter to only those who have opted into this notification setting and freq.
    let specialistIds = await Promise.all(
      [...reportIdsByUser.keys()].map(async (userId) => {
        const setting = await userSettingOverridesById(
          userId,
          USER_SETTINGS.EMAIL.KEYS.RECIPIENT_APPROVAL
        );

        if (setting && setting.value === freq) return userId;
        return null;
      })
    );

    specialistIds = specialistIds.filter((id) => id !== null);

    const users = await Promise.all(specialistIds.map(async (id) => userById(id, true)));

    const records = users.map(async (user, i) => {
      const userReportIds = reportIdsByUser.get(specialistIds[i]);
      const data = {
        user,
        reports: reports.filter((r) => userReportIds.has(r.id)),
        type: EMAIL_ACTIONS.RECIPIENT_REPORT_APPROVED_DIGEST,
        freq,
        subjectFreq,
        ...referenceData(),
      };

      await notificationQueue.add(EMAIL_ACTIONS.RECIPIENT_REPORT_APPROVED_DIGEST, data);
      return data;
    });

    return await Promise.all(records);
  } catch (err) {
    logger.info(
      `MAILER: RecipientApprovedDigest with key ${USER_SETTINGS.EMAIL.KEYS.RECIPIENT_APPROVAL} freq ${freq} error ${err}`
    );
    throw err;
  }
}

const TR_NOTIFICATION_CONFIG_DICT = {
  noSessionsCreated: {
    toDiff: 'endDate',
    debug: (email, eventId) =>
      `MAILER: Notifying ${email} that no sessions have been created for TR ${eventId}`,
    emails: [
      {
        templatePath: 'tr_owner_reminder_no_sessions',
        users: 'ownerId',
        reportPath: ({ eventStatus }) =>
          `${process.env.TTA_SMART_HUB_URI}/training-reports/${lowerCase(eventStatus).replace(' ', '-')}`,
      },
      {
        templatePath: 'tr_collaborator_reminder_no_sessions',
        users: 'collaboratorIds',
        reportPath: ({ eventStatus }) =>
          `${process.env.TTA_SMART_HUB_URI}/training-reports/${lowerCase(eventStatus).replace(' ', '-')}`,
      },
    ],
  },
  missingEventInfo: {
    toDiff: 'startDate',
    debug: (email, eventId) =>
      `MAILER: Notifying ${email} that they need to complete event info for TR ${eventId}`,
    emails: [
      {
        templatePath: 'tr_owner_reminder_event',
        users: 'ownerId',
        reportPath: ({ eventId }) => `${process.env.TTA_SMART_HUB_URI}/training-report/${eventId}`,
      },
      {
        templatePath: 'tr_collaborator_reminder_event',
        users: 'collaboratorIds',
        reportPath: ({ eventId }) => `${process.env.TTA_SMART_HUB_URI}/training-report/${eventId}`,
      },
    ],
  },
  missingSessionInfo: {
    toDiff: 'startDate',
    debug: (email, eventId) =>
      `MAILER: Notifying ${email} that they need to complete session info for TR ${eventId}`,
    emails: [
      {
        templatePath: 'tr_owner_reminder_session',
        users: 'ownerId',
        reportPath: ({ eventId, sessionId }) =>
          `${process.env.TTA_SMART_HUB_URI}/training-report/${eventId}/session/${sessionId}`,
      },
      {
        templatePath: 'tr_collaborator_reminder_session',
        users: 'collaboratorIds',
        reportPath: ({ eventId, sessionId }) =>
          `${process.env.TTA_SMART_HUB_URI}/training-report/${eventId}/session/${sessionId}`,
      },
      {
        templatePath: 'tr_poc_reminder_session',
        users: 'pocIds',
        reportPath: ({ eventId, sessionId }) =>
          `${process.env.TTA_SMART_HUB_URI}/training-report/${eventId}/session/${sessionId}`,
      },
    ],
  },
  eventNotCompleted: {
    toDiff: 'endDate',
    debug: (email, eventId) =>
      `MAILER: Notifying ${email} that they need to complete event ${eventId}`,
    emails: [
      {
        templatePath: 'tr_owner_reminder_event_not_completed',
        reportPath: ({ eventId }) =>
          `${process.env.TTA_SMART_HUB_URI}/training-report/view/${eventId}`,
        users: 'ownerId',
      },
    ],
  },
};

export async function trainingReportTaskDueNotifications(freq) {
  const date = frequencyToInterval(freq);
  logger.info(`MAILER: Starting Training Report Task Due Notifications with freq ${freq}`);
  try {
    if (!date) {
      throw new Error('date is null');
    }

    // get all outstanding training reports
    // eslint-disable-next-line global-require
    const { getTrainingReportAlerts } = require('../../services/event');
    // imported here to avoid circular dependency import

    const alerts = await getTrainingReportAlerts();

    const today = moment().startOf('day');
    const emailData = alerts.reduce((accumulatedEmailData, alert) => {
      const alertTypeConfig = TR_NOTIFICATION_CONFIG_DICT[alert.alertType];
      // Some kind of garbage type got in the alerts,
      // we don't know how to handle it
      if (!alertTypeConfig) {
        return accumulatedEmailData;
      }

      const { toDiff } = alertTypeConfig;
      // If the alert[toDiff] is falsy, we do not have a date to diff against
      // and can't send an email
      if (!alert[toDiff]) {
        return accumulatedEmailData;
      }

      const dateToDiff = moment(alert[toDiff], 'MM/DD/YYYY').startOf('day');

      const diff = today.diff(dateToDiff, 'days');
      // Depending on the diff, the subject starts a certain way
      // either "Reminder" or "Past due"
      let prefix = '';
      if (diff >= 20) {
        if (diff === 20) {
          prefix = 'Reminder:';
        }

        // if diff is 40 or ten days after 40...
        if (diff === 40 || (diff > 40 && diff % 10 === 0)) {
          prefix = 'Past due:';
        }
      }

      // if we don't have a prefix, we don't send an email
      if (!prefix) {
        return accumulatedEmailData;
      }

      const emailsForAlert = alertTypeConfig.emails;
      // we run this for a for loop first so we can format the data
      // for easy promise-consumption
      emailsForAlert.forEach((emailConfig) => {
        const { users, templatePath, reportPath } = emailConfig;

        // flatten the array and remove any nulls
        const userIds = [alert[users]]
          .flat()
          .map((v) => Number(v))
          .filter((id) => id);

        userIds.forEach((id) => {
          const data = {
            displayId: alert.eventId,
            prefix,
            // send the alert and the users (remember, users is ownerId | collaboratorIds | pocIds)
            // to obtain the specific destination
            reportPath: reportPath(alert, users),
            debugMessage: alertTypeConfig.debug,
            templatePath,
            userId: id,
          };

          accumulatedEmailData.push(data);
        });
      });

      return accumulatedEmailData;
    }, []); // close reducer

    // we are going to store our users here
    // so that we don't requery the same user multiple times
    // for different reports (small user pool for TRs, lots of duplication)
    const userMap = new Map();

    return Promise.all(
      emailData.map(async (mail) => {
        // check our map to see if we have the user already
        // if not, query the user and store it
        const { userId } = mail;
        let user = userMap.get(userId);
        if (!user) {
          user = await userById(userId, true);

          if (!user) {
            return null;
          }

          userMap.set(userId, user);
        }

        const emailTo = filterAndDeduplicateEmails([user.email]);

        if (!emailTo || emailTo.length === 0) {
          return null;
        }

        const data = {
          displayId: mail.displayId,
          report: {
            displayId: mail.displayId,
          },
          prefix: mail.prefix,
          reportPath: mail.reportPath,
          emailTo,
          debugMessage: mail.debugMessage(user.email, mail.displayId),
          templatePath: mail.templatePath,
        };

        logger.info(
          `Sending ${mail.templatePath} to ${emailTo.join(', ')} for TR ${mail.displayId}`
        );

        notificationQueue.add(EMAIL_ACTIONS.TRAINING_REPORT_TASK_DUE, data);

        return data;
      })
    );
  } catch (err) {
    logger.info(`MAILER: trainingReportTaskDueNotifications with freq ${freq} error ${err}`);
    throw err;
  }
}

/**
 * Retrieves the correct template based on parameters and send a digest email.
 *
 * @param {*} job - job containing data
 * @param {*} transport - nodemailer transport
 *
 */
export const notifyDigest = (job, transport = defaultTransport) => {
  if (process.env.SEND_NOTIFICATIONS !== 'true') return null;

  const { user, reports, type, freq, subjectFreq } = job.data;

  logger.debug(`MAILER: Attempting to create ${user.email}'s ${type} digest for ${freq}`);

  return sendIfEnabled([user.email], (toEmails) => {
    logger.debug(`MAILER: Creating ${user.email}'s ${type} digest for ${freq}`);
    const reportLink = DIGEST_CONFIG[type]?.reportLink ?? activityReportDigestLink;
    const reportsWithLinks = (reports ?? []).map((report) => ({
      ...report,
      link: `${process.env.TTA_SMART_HUB_URI}${reportLink(report)}`,
    }));

    const templateType = reports && reports.length > 0 ? 'digest' : 'digest_empty';

    return createEmailSender(transport).send({
      template: path.resolve(emailTemplatePath, templateType),
      message: {
        to: toEmails,
      },
      locals: {
        user,
        reports: reportsWithLinks,
        type,
        freq,
        subjectFreq,
      },
    });
  });
};

// All TR notification actions use sendTrainingReportNotification
const TR_EMAIL_ACTIONS = [
  EMAIL_ACTIONS.TRAINING_REPORT_COLLABORATOR_ADDED,
  EMAIL_ACTIONS.TRAINING_REPORT_SESSION_CREATED,
  EMAIL_ACTIONS.TRAINING_REPORT_SESSION_SUBMITTED,
  EMAIL_ACTIONS.TRAINING_REPORT_SESSION_NEEDS_ACTION,
  EMAIL_ACTIONS.TRAINING_REPORT_EVENT_COMPLETED,
  EMAIL_ACTIONS.TRAINING_REPORT_EVENT_IMPORTED,
  EMAIL_ACTIONS.TRAINING_REPORT_TASK_DUE,
  EMAIL_ACTIONS.TRAINING_REPORT_POC_ADDED,
];

// All digest actions use notifyDigest; derive from DIGEST_CONFIG so new entries auto-register
const DIGEST_EMAIL_ACTIONS = [
  ...Object.keys(DIGEST_CONFIG),
  EMAIL_ACTIONS.RECIPIENT_REPORT_APPROVED_DIGEST,
];

export const processNotificationQueue = () => {
  notificationQueue.on('failed', onFailedNotification);
  notificationQueue.on('completed', onCompletedNotification);
  increaseListeners(notificationQueue, 10);

  // Instant notifications
  const instantProcessors = [
    [EMAIL_ACTIONS.NEEDS_ACTION, notifyChangesRequested],
    [EMAIL_ACTIONS.SUBMITTED, notifyApproverAssigned],
    [EMAIL_ACTIONS.APPROVED, notifyReportApproved],
    [EMAIL_ACTIONS.APPROVER_APPROVED, notifyApproverReportApproved],
    [EMAIL_ACTIONS.COLLABORATOR_ADDED, notifyCollaboratorAssigned],
    [EMAIL_ACTIONS.RECIPIENT_REPORT_APPROVED, notifyRecipientReportApproved],
    [
      EMAIL_ACTIONS.COLLABORATOR_REPORT_SUBMITTED_FOR_REVIEW,
      notifyCollaboratorReportSubmittedForReview,
    ],
    [EMAIL_ACTIONS.CREATOR_REPORT_SUBMITTED_FOR_REVIEW, notifyCreatorReportSubmittedForReview],
    [EMAIL_ACTIONS.MONITORING_DETAILS_ADDED, notifyMonitoringDetailsAdded],
  ];
  instantProcessors.forEach(([action, handler]) => {
    notificationQueue.process(action, transactionQueueWrapper(handler, action));
  });

  // Digest notifications (all use notifyDigest)
  DIGEST_EMAIL_ACTIONS.forEach((action) => {
    notificationQueue.process(action, transactionQueueWrapper(notifyDigest, action));
  });

  // Training report notifications (all use sendTrainingReportNotification)
  TR_EMAIL_ACTIONS.forEach((action) => {
    notificationQueue.process(
      action,
      transactionQueueWrapper(sendTrainingReportNotification, action)
    );
  });
};

/**
 * @param {User} user
 * @param {string} token
 * @returns Promise<any>
 */
export const sendEmailVerificationRequestWithToken = (
  user,
  token,
  transport = defaultTransport
) => {
  const toEmails = filterAndDeduplicateEmails([user.email]);

  if (toEmails.length === 0) {
    return null;
  }

  const uri = `${process.env.TTA_SMART_HUB_URI}/account/notifications/${token}`;

  return createEmailSender(transport).send({
    template: path.resolve(emailTemplatePath, 'email_verification'),
    message: {
      to: toEmails,
    },
    locals: {
      token,
      uri,
    },
  });
};

export default defaultTransport;
