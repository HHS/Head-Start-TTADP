import * as path from 'path';
import { compileFile } from 'pug';
import { EMAIL_ACTIONS } from '../../constants';
import { logger } from '../../logger';
import { createMailerLog } from '../../services/mailerLog';

const emailTemplatePath = path.join(process.cwd(), 'email_templates');

/**
 * Creates an email log entry for on-demand notifications
 *
 * @param {*} job - job containig data
 * @param {boolean} success - success
 * @param {*} result - notification result
 *
 */
export default async function logEmailNotification(job, success, result) {
  let subject;
  let emailTo;
  let template;
  let newCollaborator;
  let newApprover;
  let collabArray;
  let approverArray;
  let programSpecialists;
  let collaboratorEmailAddresses;
  const { data } = job;
  const { report, approversWithSettings: approvers = [] } = data;
  const { author, activityReportCollaborators = [] } = report;
  let templateLocals = report;
  let activityReportIds = [report.id];

  try {
    switch (job.name) {
      case EMAIL_ACTIONS.COLLABORATOR_ADDED:
        newCollaborator = data.newCollaborator;
        emailTo = newCollaborator ? [newCollaborator.email] : [''];
        template = path.resolve(emailTemplatePath, 'collaborator_added', 'subject.pug');
        break;
      case EMAIL_ACTIONS.SUBMITTED:
        newApprover = data.newApprover;
        emailTo = newApprover ? [newApprover.user.email] : [''];
        template = path.resolve(emailTemplatePath, 'manager_approval_requested', 'subject.pug');
        break;
      case EMAIL_ACTIONS.NEEDS_ACTION:
        collabArray = activityReportCollaborators.map((c) => c.user.email);
        approverArray = approvers.map((a) => a.user.email);
        emailTo = [author ? author.email : '', ...collabArray, ...approverArray];
        template = path.resolve(emailTemplatePath, 'changes_requested_by_manager', 'subject.pug');
        break;
      case EMAIL_ACTIONS.APPROVED:
        collaboratorEmailAddresses = activityReportCollaborators.map((c) => c.user.email);
        emailTo = [author ? author.email : '', ...collaboratorEmailAddresses];
        template = path.resolve(emailTemplatePath, 'report_approved', 'subject.pug');
        break;
      case EMAIL_ACTIONS.APPROVER_APPROVED:
        emailTo = approvers.map((a) => a.user.email);
        template = path.resolve(emailTemplatePath, 'report_approved_approver', 'subject.pug');
        templateLocals = { ...report, approverName: data.approverName };
        break;
      case EMAIL_ACTIONS.RECIPIENT_REPORT_APPROVED:
        programSpecialists = data.programSpecialists;
        emailTo = programSpecialists.map((ps) => ps.email);
        report.recipientNamesDisplay = data.recipients
          .map((r) => r.name)
          .join(', ')
          .trim();
        template = path.resolve(emailTemplatePath, 'recipient_report_approved', 'subject.pug');
        break;
      case EMAIL_ACTIONS.COLLABORATOR_REPORT_SUBMITTED_FOR_REVIEW:
        emailTo = data.collaborator ? [data.collaborator.email] : [''];
        template = path.resolve(
          emailTemplatePath,
          'collaborator_report_submitted_for_review',
          'subject.pug'
        );
        templateLocals = { ...report, isResubmission: data.isResubmission };
        break;
      case EMAIL_ACTIONS.CREATOR_REPORT_SUBMITTED_FOR_REVIEW:
        emailTo = data.creator ? [data.creator.email] : [''];
        template = path.resolve(
          emailTemplatePath,
          'creator_report_submitted_for_review',
          'subject.pug'
        );
        templateLocals = { ...report, isResubmission: data.isResubmission };
        break;
      case EMAIL_ACTIONS.TRAINING_REPORT_COLLABORATOR_ADDED:
      case EMAIL_ACTIONS.TRAINING_REPORT_SESSION_CREATED:
      case EMAIL_ACTIONS.TRAINING_REPORT_SESSION_SUBMITTED:
      case EMAIL_ACTIONS.TRAINING_REPORT_SESSION_NEEDS_ACTION:
      case EMAIL_ACTIONS.TRAINING_REPORT_EVENT_COMPLETED:
      case EMAIL_ACTIONS.TRAINING_REPORT_TASK_DUE:
      case EMAIL_ACTIONS.TRAINING_REPORT_EVENT_IMPORTED:
      case EMAIL_ACTIONS.TRAINING_REPORT_POC_ADDED:
        emailTo = data.emailTo;
        template = path.resolve(emailTemplatePath, data.templatePath, 'subject.pug');
        // TR subjects can use the session name or prefix, which aren't on the report
        templateLocals = data;
        break;
      case EMAIL_ACTIONS.MONITORING_DETAILS_ADDED:
        emailTo = [data.user.email];
        template = path.resolve(emailTemplatePath, 'monitoring_details_added', 'subject.pug');
        templateLocals = data;
        // report.id is a DeliveredReview id, not an Activity Report
        activityReportIds = [];
        break;
      default:
        logger.error(`Unknown job name: ${job.name}`);
        throw new Error(`Unknown job name: ${job.name}`);
    }
    subject = compileFile(template)(templateLocals);
    const mailerLogEntry = await createMailerLog({
      jobId: job.id,
      emailTo,
      action: job.name,
      subject,
      activityReports: activityReportIds,
      success,
      result,
    });
    return mailerLogEntry;
  } catch (err) {
    logger.error(`Unable to create a log notification record: ${err} ${err.stack}`);
    return null;
  }
}

/**
 * Creates an email log entry for digest notifications
 *
 * @param {*} job - job containig data
 * @param {boolean} success - success
 * @param {*} result - notification result
 *
 */
export async function logDigestEmailNotification(job, success, result) {
  let subject;
  const { data } = job;
  const { user, reports, subjectFreq } = data;
  // the monitoring digest lists recipients, not Activity Reports
  const isMonitoringDigest = job.name === EMAIL_ACTIONS.MONITORING_DETAILS_ADDED_DIGEST;
  const template = path.resolve(emailTemplatePath, 'digest', 'subject.pug');
  const emailTo = user ? [user.email] : [''];

  try {
    subject = compileFile(template)({ type: job.name, subjectFreq });
    const mailerLogEntry = await createMailerLog({
      jobId: job.id,
      emailTo,
      action: job.name,
      subject,
      activityReports: isMonitoringDigest ? [] : reports.map((r) => r.id),
      success,
      result,
    });
    return mailerLogEntry;
  } catch (err) {
    logger.error(`Unable to create a log notification record: ${err}`);
    return null;
  }
}
