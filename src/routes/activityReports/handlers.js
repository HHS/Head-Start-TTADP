import { APPROVER_STATUSES, DECIMAL_BASE, REPORT_STATUSES } from '@ttahub/common';
import stringify from 'csv-stringify/lib/sync';
import { once } from 'events';
import { uniq } from 'lodash';
import { EMAIL_ACTIONS, USER_SETTINGS } from '../../constants';
import { goalsForGrants, setActivityReportGoalAsActivelyEdited } from '../../goalServices/goals';
import handleErrors from '../../lib/apiErrorHandler';
import {
  ACTIVITY_REPORT_EDITABLE_FIELDS,
  CREATE_ONLY_REPORT_FIELDS,
  pickEditableFields,
} from '../../lib/editableReportFields';
import {
  approverAssignedNotification,
  approverReportApprovedNotification,
  changesRequestedNotification,
  collaboratorAssignedNotification,
  collaboratorReportSubmittedForReviewNotification,
  creatorReportSubmittedForReviewNotification,
  programSpecialistRecipientReportApprovedNotification,
  reportApprovedNotification,
} from '../../lib/mailer';
import parsePositiveInteger from '../../lib/parsePositiveInteger';
import { activityReportToCsvRecord, extractListOfGoalsAndObjectives } from '../../lib/transform';
import validateOtherEntityObjectives from '../../lib/validateOtherEntityObjectives';
import { auditLogger, logger } from '../../logger';
import SCOPES from '../../middleware/scopeConstants';
import {
  ActivityReportApprover,
  ActivityReportGoal,
  ActivityReport as ActivityReportModel,
  Role,
  User as UserModel,
} from '../../models';
import ActivityReport from '../../policies/activityReport';
import User from '../../policies/user';
import { getUserReadRegions, setReadRegions } from '../../services/accessValidation';
import { syncApprovers, upsertApprover } from '../../services/activityReportApprovers';
import { streamActivityReportExportCsv } from '../../services/activityReportExports';
import {
  activityReportAlerts,
  activityReportAndRecipientsById,
  activityReportByLegacyId,
  activityReports,
  activityReportsForCleanup,
  adminResetReportToDraft,
  assertApproversAreNotParticipants,
  createOrUpdate,
  getAllDownloadableActivityReportAlerts,
  getAllDownloadableActivityReports,
  getDownloadableActivityReportsByIds,
  getObjectiveSupportTypeSubmissionError,
  handleSoftDeleteReport,
  lockActivityReport,
  possibleRecipients,
  setStatus,
} from '../../services/activityReports';
import { currentUserId } from '../../services/currentUser';
import { grantRegionsById } from '../../services/grant';
import { groupsByRegion } from '../../services/groups';
import {
  archiveApproverApprovedNotificationForUser,
  archiveApproverApprovedNotifications,
  archiveApproverSubmittedNotificationsForUser,
  archiveNeedsActionNotifications,
  archiveResubmittedNotifications,
  createApproverSubmittedNotification,
  createChangesRequestedNotification,
  createCollaboratorSubmittedNotification,
  createCreatorSubmittedNotification,
  createNotificationForCollaborators,
  createReportApprovedNotification,
  createReportApprovedNotificationForApprovers,
  createReportApprovedNotificationForCollaborators,
  createResubmittedNotificationForApprovers,
  createResubmittedNotificationForCollaborators,
  createResubmittedNotificationForCreator,
  programSpecialistsForReport,
} from '../../services/notifications/activityReport';
import { getObjectivesByReportId, saveObjectivesForReport } from '../../services/objectives';
import { userSettingOverridesById } from '../../services/userSettings';
import { userById, usersWithPermissions } from '../../services/users';

const { APPROVE_REPORTS } = SCOPES;

const namespace = 'SERVICE:ACTIVITY_REPORTS';

const logContext = {
  namespace,
};

export const LEGACY_WARNING =
  'Reports done before March 17, 2021 may have blank fields. These were done in a SmartSheet, not the TTA Hub.';

async function sendActivityReportCSV(reports, res) {
  const csvRows = await Promise.all(reports.map((r) => activityReportToCsvRecord(r)));

  // base options
  let options = {
    header: true,
    quoted: true,
    quoted_empty: true,
  };

  let warning = '';

  // if we have some rows, we need to extract a list of goals and objectives and format the columns
  if (csvRows.length > 0) {
    const goalsAndObjectives = extractListOfGoalsAndObjectives(csvRows);

    options = {
      ...options,
      columns: [
        {
          key: 'displayId',
          header: 'Report ID',
        },
        {
          key: 'creatorName',
          header: 'Creator',
        },
        {
          key: 'collaborators',
          header: 'Collaborators',
        },
        {
          key: 'approvers',
          header: 'Approvers',
        },
        {
          key: 'programSpecialistName',
          header: 'Program Specialists',
        },
        {
          key: 'requester',
          header: 'Requester',
        },
        {
          key: 'activityRecipientType',
          header: 'Recipient or other entity',
        },
        {
          key: 'activityRecipients',
          header: 'Recipient name/other entity name',
        },
        {
          key: 'programTypes',
          header: 'Program types',
        },
        {
          key: 'reason',
          header: 'Reason',
        },
        {
          key: 'targetPopulations',
          header: 'Target population',
        },
        {
          key: 'startDate',
          header: 'Start date',
        },
        {
          key: 'endDate',
          header: 'End date',
        },
        {
          key: 'ttaType',
          header: 'TTA type',
        },
        {
          key: 'language',
          header: 'Language',
        },
        {
          key: 'deliveryMethod',
          header: 'Delivery method',
        },
        {
          key: 'virtualDeliveryType',
          header: 'Virtual delivery type',
        },
        {
          key: 'duration',
          header: 'Duration',
        },
        {
          key: 'participants',
          header: 'Participant roles',
        },
        {
          key: 'numberOfParticipants',
          header: 'Number of participants',
        },
        {
          key: 'files',
          header: 'Attachments',
        },
        {
          key: 'context',
          header: 'Context',
        },
        ...goalsAndObjectives.map((objective) => ({
          key: objective,
          // capitalize each word and space them out (no '-' in there)
          header: objective
            .split('-')
            .map((w) => `${w.charAt(0).toUpperCase()}${w.slice(1)}`)
            .join(' '),
        })),
        {
          key: 'specialistNextSteps',
          header: 'Specialist next steps',
        },
        {
          key: 'specialistNextStepsCompleteDate',
          header: 'Specialist next steps anticipated completion date',
        },
        {
          key: 'recipientNextSteps',
          header: 'Recipient next steps',
        },
        {
          key: 'recipientNextStepsCompleteDate',
          header: 'Recipient next steps anticipated completion date',
        },
        {
          key: 'createdAt',
          header: 'Created date',
        },
        {
          key: 'submittedDate',
          header: 'Submitted date',
        },
        {
          key: 'approvedAt',
          header: 'Approved date',
        },
        {
          key: 'lastSaved',
          header: 'Last saved',
        },
        {
          key: 'recipientInfo',
          header: 'Recipient name - Grant number - Recipient ID',
        },
        {
          key: 'topics',
          header: 'Legacy Topics covered',
        },
        {
          key: 'ECLKCResourcesUsed',
          header: 'Legacy ECLKC resources',
        },
        {
          key: 'nonECLKCResourcesUsed',
          header: 'Legacy Non-ECLKC resources',
        },
        {
          key: 'files',
          header: 'Legacy Attachments',
        },
        {
          key: 'stateCode',
          header: 'State code',
        },
      ],
    };

    warning = `"${LEGACY_WARNING}"${options.columns.map(() => ',')}`;
    warning = `${warning.substring(0, warning.length - 1)}\n`;
  }

  const csvData = stringify(csvRows, options);

  res.attachment('activity-reports.csv');
  res.send(`\ufeff${warning}${csvData}`);
}

export async function updateLegacyFields(req, res) {
  try {
    const { legacyReportId } = req.params;
    const report = await activityReportByLegacyId(legacyReportId);
    if (!report) {
      res.sendStatus(404);
      return;
    }
    // no authorization here because the entire route is only available to admins
    const imported = { ...report.imported, ...req.body };
    logger.debug(`Saving new data: ${JSON.stringify(imported, null, 2)}`);
    const userId = await currentUserId(req, res);

    const savedReport = await createOrUpdate({ imported }, report, userId);
    res.json(savedReport);
  } catch (error) {
    await handleErrors(req, res, error, logContext);
  }
}

export async function getLegacyReport(req, res) {
  try {
    const { legacyReportId } = req.params;
    const report = await activityReportByLegacyId(legacyReportId);
    if (!report) {
      res.sendStatus(404);
      return;
    }
    const userId = await currentUserId(req, res);
    const user = await userById(userId);
    const authorization = new ActivityReport(user, report);

    if (!authorization.canViewLegacy()) {
      res.sendStatus(403);
      return;
    }
    res.json(report);
  } catch (error) {
    await handleErrors(req, res, error, logContext);
  }
}

/**
 * Gets all goals for any number of grants for use in an activity report.
 * The caller must be able to read every region the requested grants belong to.
 *
 * @param {*} req - request
 * @param {*} res - response
 */
export async function getGoals(req, res) {
  try {
    const { grantIds } = req.query;

    // Reject missing or malformed ids up front so none can slip past the region check.
    const parsedGrantIds =
      grantIds === undefined ? [] : [grantIds].flat().map(parsePositiveInteger);
    if (!parsedGrantIds.length || parsedGrantIds.includes(null)) {
      res.sendStatus(400);
      return;
    }
    const uniqueGrantIds = uniq(parsedGrantIds);

    // Administrators can read goals in every region (the admin Close Goals page uses this route).
    const userId = await currentUserId(req, res);
    if (res.headersSent) return;
    if (!userId) {
      res.sendStatus(401);
      return;
    }
    const user = await userById(userId);
    let readRegions = null;
    if (!new User(user).isAdmin()) {
      // Authorize against the regions of the grants actually requested. An unknown id is
      // denied rather than dropped, so a mixed list never returns partial results.
      const grants = await grantRegionsById(uniqueGrantIds);
      readRegions = await getUserReadRegions(userId);
      if (
        grants.length !== uniqueGrantIds.length ||
        !grants.every(({ regionId }) => readRegions.includes(regionId))
      ) {
        res.sendStatus(403);
        return;
      }
    }

    const goals = await goalsForGrants(uniqueGrantIds, readRegions);
    res.json(goals);
  } catch (error) {
    await handleErrors(req, res, error, logContext);
  }
}

/**
 * Save Objectives for non-entity Reports.
 *
 * @param {*} req - request
 * @param {*} res - response
 */
export async function saveOtherEntityObjectivesForReport(req, res) {
  try {
    const { objectivesWithoutGoals, activityReportId, region } = req.body;
    const userId = await currentUserId(req, res);
    const user = await userById(userId);
    const authorization = new User(user);
    const report = await ActivityReportModel.findByPk(activityReportId);

    if (
      !report ||
      Number(region) !== report.regionId ||
      !authorization.canWriteInRegion(report.regionId)
    ) {
      res.sendStatus(403);
      return;
    }

    if (!validateOtherEntityObjectives(objectivesWithoutGoals)) {
      res.sendStatus(400);
      return;
    }

    // Lock before saving, so an overlapping save of this report waits here and then reads fresh data.
    await lockActivityReport(activityReportId);
    await saveObjectivesForReport(objectivesWithoutGoals, report);
    const updatedObjectives = await getObjectivesByReportId(activityReportId);
    res.json(updatedObjectives);
  } catch (error) {
    await handleErrors(req, res, error, logContext);
  }
}

/**
 * Gets all users that have approve permissions for the current user's
 * regions.
 *
 * @param {*} req - request
 * @param {*} res - response
 */
export async function getApprovers(req, res) {
  const { region } = req.query;
  const userId = await currentUserId(req, res);
  const user = await userById(userId);
  const authorization = new User(user);

  if (!authorization.canViewUsersInRegion(parseInt(region, DECIMAL_BASE))) {
    res.sendStatus(403);
    return;
  }

  try {
    const users = await usersWithPermissions([region], [APPROVE_REPORTS]);
    res.json(users);
  } catch (error) {
    await handleErrors(req, res, error, logContext);
  }
}

/**
 * Gets all groups that are shared for this user in the region.
 * regions.
 *
 * @param {*} req - request
 * @param {*} res - response
 */
export async function getGroups(req, res) {
  const { region } = req.query;
  const userId = await currentUserId(req, res);
  const user = await userById(userId);
  const authorization = new User(user);
  const regionNumber = parseInt(region, DECIMAL_BASE);
  if (!authorization.canWriteInRegion(regionNumber)) {
    res.sendStatus(403);
    return;
  }

  try {
    // Get groups for shared users and region.
    // TODO: Add a optional check for shared users.
    const groups = await groupsByRegion(regionNumber, userId);

    res.json(groups);
  } catch (error) {
    await handleErrors(req, res, error, logContext);
  }
}

/**
 * Checks if author and collaborators and program specialists
 * are subscribed to the immediate notifications.
 *
 * @param {*} report - activity report
 * @param {*} setting - a setting object with "key" and "value" keys
 * @returns {Promise<Array>} - an array containing an author and collaborators that subscribe
 */
async function checkEmailSettings(report, setting) {
  const { author, activityReportCollaborators, approvers } = report;
  const shouldCheckApprovers =
    setting === USER_SETTINGS.EMAIL.KEYS.CHANGE_REQUESTED ||
    setting === USER_SETTINGS.EMAIL.KEYS.APPROVAL;

  const settingForAuthor = author ? await userSettingOverridesById(author.id, setting) : null;

  const authorWithSetting =
    settingForAuthor && settingForAuthor.value === USER_SETTINGS.EMAIL.VALUES.IMMEDIATELY
      ? author
      : null;

  const settingsForAllCollabs = activityReportCollaborators
    ? await Promise.all(
        activityReportCollaborators.map((c) => userSettingOverridesById(c.userId, setting))
      )
    : [];

  const collabsWithSettings = activityReportCollaborators
    ? activityReportCollaborators.filter((_value, index) => {
        if (!settingsForAllCollabs[index]) {
          return false;
        }
        return settingsForAllCollabs[index].value === USER_SETTINGS.EMAIL.VALUES.IMMEDIATELY;
      })
    : [];

  const settingForApprovers =
    shouldCheckApprovers && approvers
      ? await Promise.all(approvers.map((a) => userSettingOverridesById(a.user.id, setting)))
      : [];

  const approversWithSettings =
    shouldCheckApprovers && approvers
      ? approvers.filter((_value, index) => {
          if (!settingForApprovers[index]) {
            return false;
          }
          return settingForApprovers[index].value === USER_SETTINGS.EMAIL.VALUES.IMMEDIATELY;
        })
      : [];

  let programSpecialistsToNotify = await programSpecialistsForReport(report.id);

  // For each program specialist ID number, I want to make sure they
  // are subscribed to immediate notifications given the `setting` key.
  programSpecialistsToNotify = await Promise.all(
    programSpecialistsToNotify.map(async (ps) => {
      const settingForPS = await userSettingOverridesById(ps.id, setting);
      if (settingForPS && settingForPS.value === USER_SETTINGS.EMAIL.VALUES.IMMEDIATELY) {
        return ps;
      }
      return null;
    })
  );

  // Filter out null values.
  programSpecialistsToNotify = programSpecialistsToNotify.filter((ps) => ps);

  // The remaining program specialists are subscribed to immediate notifications for this given key.
  // Convert <Array<{ id: number }>> to <Array<User>>.
  programSpecialistsToNotify = await Promise.all(
    programSpecialistsToNotify.map(async (ps) => userById(ps.id))
  );

  return [
    authorWithSetting,
    collabsWithSettings,
    programSpecialistsToNotify,
    approversWithSettings,
  ];
}
/**
 * Review a report, setting Approver status to approved or needs action
 *
 * @param {*} req - request
 * @param {*} res - response
 */
export async function reviewReport(req, res) {
  try {
    const { activityReportId } = req.params;

    const { status, note, approvedAtTimezone } = req.body;
    const userId = await currentUserId(req, res);

    const user = await userById(userId);
    const [report] = await activityReportAndRecipientsById(activityReportId);
    const authorization = new ActivityReport(user, report);

    if (!authorization.canReview()) {
      res.sendStatus(403);
      return;
    }

    const savedApprover = await upsertApprover({
      status,
      note,
      activityReportId,
      userId,
    });

    const [reviewedReport, activityRecipients] =
      await activityReportAndRecipientsById(activityReportId);

    if (reviewedReport.calculatedStatus === REPORT_STATUSES.APPROVED) {
      await ActivityReportModel.update({ approvedAtTimezone }, { where: { id: activityReportId } });

      // Notify program specialists of this approval if they
      // have a grant recipient associated with this report.
      const [, , programSpecialists] = await checkEmailSettings(
        reviewedReport,
        USER_SETTINGS.EMAIL.KEYS.RECIPIENT_APPROVAL
      );

      programSpecialistRecipientReportApprovedNotification(
        report,
        programSpecialists,
        activityRecipients
      );
    }

    const approverName = savedApprover && savedApprover.user ? savedApprover.user.name : undefined;

    // Notify the author and collaborators every time an approver approves the report,
    // naming the approver who just acted. The acting approver is excluded so they don't
    // email themselves.
    if (status === REPORT_STATUSES.APPROVED) {
      const [authorWithSetting, collabsWithSettings, , approversWithSettings] =
        await checkEmailSettings(reviewedReport, USER_SETTINGS.EMAIL.KEYS.APPROVAL);

      const recipientAuthor =
        authorWithSetting && authorWithSetting.id !== userId ? authorWithSetting : null;
      const recipientCollabs = collabsWithSettings.filter((c) => c.userId !== userId);

      reportApprovedNotification(reviewedReport, recipientAuthor, recipientCollabs, approverName);

      // TTAHUB-5583: notify the report's other approvers (excluding the acting approver)
      // that an approver has approved the report.
      const recipientApprovers = approversWithSettings.filter((a) => a.user.id !== userId);
      approverReportApprovedNotification(reviewedReport, recipientApprovers, approverName);
    }

    if (reviewedReport.calculatedStatus === REPORT_STATUSES.NEEDS_ACTION) {
      const [authorWithSetting, collabsWithSettings, , approversWithSettings] =
        await checkEmailSettings(reviewedReport, USER_SETTINGS.EMAIL.KEYS.CHANGE_REQUESTED);

      changesRequestedNotification(
        reviewedReport,
        savedApprover,
        // author, unless they are the approver who triggered this workflow
        authorWithSetting && authorWithSetting.id !== userId ? authorWithSetting : null,
        // collaborators, minus the approver whose review triggered this workflow
        collabsWithSettings.filter((c) => c.userId !== userId),
        // approvers, minus the approver whose review triggered this workflow
        approversWithSettings.filter((a) => a.user.id !== userId)
      );
    }

    if (status === REPORT_STATUSES.APPROVED) {
      const approverIds = new Set(
        (reviewedReport.approvers || []).map((approver) => approver.user?.id ?? approver.userId)
      );

      // An author who is also one of the report's other approvers gets the approver-specific
      // notification below instead — both types render identical text but competing CTAs, and the
      // service dedup keys on type, so sending both leaves two rows for the same event. Mirrors
      // the collaborator rule below.
      const suppressAuthorApprovedNotification =
        reviewedReport.author.id !== userId && approverIds.has(reviewedReport.author.id);

      if (!suppressAuthorApprovedNotification) {
        await createReportApprovedNotification(
          reviewedReport.author.id,
          {
            ...reviewedReport.toJSON(),
            activityRecipients,
          },
          approverName
        );
      }

      // Approvers receive their role-specific notification, even when collaborating.
      // The author is already notified above.
      const collaboratorsToNotify = (reviewedReport.activityReportCollaborators || [])
        .map((collab) => ({ userId: collab.user?.id ?? collab.userId }))
        .filter(
          ({ userId: collabUserId }) =>
            typeof collabUserId === 'number' &&
            collabUserId !== userId &&
            collabUserId !== reviewedReport.author.id &&
            !approverIds.has(collabUserId)
        );

      await createReportApprovedNotificationForCollaborators(
        collaboratorsToNotify,
        {
          ...reviewedReport.toJSON(),
          activityRecipients,
        },
        approverName
      );

      // TTAHUB-5581: notify the report's other approvers that an approver approved it.
      // The acting approver just approved, so their own approver-approved notification is
      // archived rather than re-created.
      await archiveApproverApprovedNotificationForUser(reviewedReport.id, userId);
      // The acting approver has reviewed the report, so their "submitted for approval" CTA is stale.
      await archiveApproverSubmittedNotificationsForUser(reviewedReport.id, userId);

      if (reviewedReport.calculatedStatus === REPORT_STATUSES.APPROVED) {
        // Clear earlier approver-approved notifications before creating the final-approval ones,
        // so the final-approval notifications stay active until the recipient dismisses them.
        await archiveApproverApprovedNotifications(reviewedReport.id);
      }

      // Notify other approvers on every approval, including the final one. The CTA is
      // informational once the recipient has approved or requested changes.
      const otherApproversToNotify = (reviewedReport.approvers || [])
        .map((approver) => ({
          userId: approver.user?.id ?? approver.userId,
          hasApproved:
            approver.status === APPROVER_STATUSES.APPROVED ||
            approver.status === APPROVER_STATUSES.NEEDS_ACTION,
        }))
        .filter(
          ({ userId: approverUserId }) =>
            typeof approverUserId === 'number' && approverUserId !== userId
        );

      await createReportApprovedNotificationForApprovers(
        otherApproversToNotify,
        {
          ...reviewedReport.toJSON(),
          activityRecipients,
        },
        approverName
      );
    }

    if (status === REPORT_STATUSES.NEEDS_ACTION) {
      const { author, activityReportCollaborators, approvers } = reviewedReport;

      // A resubmission notification is obsolete once changes are requested.
      await archiveResubmittedNotifications(reviewedReport.id);
      // Clear earlier approval notifications, including the acting approver's stale CTA.
      await archiveApproverApprovedNotifications(reviewedReport.id);
      // The acting approver has reviewed the report, so their "submitted for approval" CTA is stale.
      await archiveApproverSubmittedNotificationsForUser(reviewedReport.id, userId);

      // add in-app notification
      // - for creator
      await createChangesRequestedNotification({ userId: author.id }, 'creator', {
        ...reviewedReport.toJSON(),
        activityRecipients,
        approver: savedApprover,
      });

      await Promise.all(
        // - for approvers, excluding the one who just reviewed (TTAHUB-5683)
        uniq(approvers.map((approver) => approver.user.id))
          .filter((id) => id !== userId)
          .map((id) =>
            createChangesRequestedNotification({ userId: id }, 'approver', {
              ...reviewedReport.toJSON(),
              activityRecipients,
              approver: savedApprover,
            })
          )
      );

      await Promise.all(
        // - for collaborators, excluding the acting approver and anyone already
        //   notified as an approver above
        uniq(activityReportCollaborators.map((collab) => collab?.user?.id))
          .filter((id) => id !== userId && !approvers.some((a) => a.user.id === id))
          .map((id) =>
            createChangesRequestedNotification({ userId: id }, 'collaborator', {
              ...reviewedReport.toJSON(),
              activityRecipients,
              approver: savedApprover,
            })
          )
      );
    }

    res.json(savedApprover);
  } catch (error) {
    await handleErrors(req, res, error, logContext);
  }
}

export async function resetToDraft(req, res) {
  try {
    const { activityReportId } = req.params;

    const userId = await currentUserId(req, res);
    const user = await userById(userId);
    // Lock before reading, so a concurrent approval can't land between the status check and the reset
    await lockActivityReport(activityReportId);
    const [report] = await activityReportAndRecipientsById(activityReportId);
    const authorization = new ActivityReport(user, report);

    const canReset = authorization.canReset();
    const isApproverAndCreator = authorization.isApproverAndCreator();
    const canAdminReset = authorization.canAdminReset();

    if (!isApproverAndCreator && !canReset && !canAdminReset) {
      res.sendStatus(403);
      return;
    }

    let resetReport;
    if (canAdminReset) {
      resetReport = await adminResetReportToDraft(report);
    } else {
      if (isApproverAndCreator) {
        // Reset all Approving Managers to null status.
        await ActivityReportApprover.update(
          { status: null },
          {
            where: { activityReportId },
            individualHooks: true,
          }
        );
      }

      resetReport = await setStatus(report, REPORT_STATUSES.DRAFT);
    }

    const [savedReport, activityRecipients, goalsAndObjectives, objectivesWithoutGoals] =
      resetReport;

    res.json({
      ...savedReport.dataValues,
      displayId: report.displayId,
      activityRecipients,
      goalsAndObjectives,
      objectivesWithoutGoals,
    });
  } catch (error) {
    await handleErrors(req, res, error, logContext);
  }
}

/**
 * Mark activity report submissionStatus as deleted
 *
 * @param {*} req - request
 * @param {*} res - response
 */
export async function softDeleteReport(req, res) {
  try {
    const { activityReportId } = req.params;

    const [report] = await activityReportAndRecipientsById(activityReportId);
    const userId = await currentUserId(req, res);
    const user = await userById(userId);
    const authorization = new ActivityReport(user, report);

    if (!authorization.canDelete()) {
      res.sendStatus(403);
      return;
    }

    await handleSoftDeleteReport(report);
    res.sendStatus(204);
  } catch (error) {
    await handleErrors(req, res, error, logContext);
  }
}

/**
 * Mark activity report submissionStatus as needs_action
 *
 * @param {*} req - request
 * @param {*} res - response
 */
export async function unlockReport(req, res) {
  try {
    const { activityReportId } = req.params;
    const [report] = await activityReportAndRecipientsById(activityReportId);
    const userId = await currentUserId(req, res);
    const user = await userById(userId);
    const authorization = new ActivityReport(user, report);
    if (!authorization.canUnlock()) {
      res.sendStatus(403);
      return;
    }

    // Unlocking resets all Approving Managers to NEEDS_ACTION status.
    await ActivityReportApprover.update(
      { status: APPROVER_STATUSES.NEEDS_ACTION },
      {
        where: { activityReportId },
        individualHooks: true,
      }
    );

    res.sendStatus(204);
  } catch (error) {
    await handleErrors(req, res, error, logContext);
  }
}

/**
 * Submit a report to managers for approval
 * @param {*} req - request
 * @param {*} res - response
 */
export async function submitReport(req, res) {
  try {
    const { activityReportId } = req.params;
    const { approverUserIds, additionalNotes, creatorRole } = req.body;

    const userId = await currentUserId(req, res);
    const user = await userById(userId);
    await lockActivityReport(activityReportId);
    const [report] = await activityReportAndRecipientsById(activityReportId);
    const authorization = new ActivityReport(user, report);
    const isResubmission = report.calculatedStatus === REPORT_STATUSES.NEEDS_ACTION;

    if (!authorization.canUpdate()) {
      res.sendStatus(403);
      return;
    }

    assertApproversAreNotParticipants(approverUserIds, report);

    const supportTypeError = await getObjectiveSupportTypeSubmissionError(activityReportId);
    if (supportTypeError) {
      auditLogger.error(supportTypeError);
      res.status(400).send(supportTypeError);
      return;
    }

    // Update Activity Report notes and submissionStatus
    const savedReport = await createOrUpdate(
      {
        additionalNotes,
        creatorRole,
        submissionStatus: REPORT_STATUSES.SUBMITTED,
      },
      report,
      userId
    );

    // Create, restore or destroy this report's approvers
    const currentApprovers = await syncApprovers(activityReportId, approverUserIds);

    // The user submitting the report should not be notified for their own
    // submission, even if they are also one of the report's approvers.
    const approversToNotify = currentApprovers.filter((a) => a.userId !== userId);

    const settingsForAllCurrentApprovers = await Promise.all(
      approversToNotify.map((a) =>
        userSettingOverridesById(a.userId, USER_SETTINGS.EMAIL.KEYS.SUBMITTED_FOR_REVIEW)
      )
    );
    const currentApproversWithSettings = approversToNotify.filter((_value, index) => {
      if (!settingsForAllCurrentApprovers[index]) {
        return false;
      }
      return settingsForAllCurrentApprovers[index].value === USER_SETTINGS.EMAIL.VALUES.IMMEDIATELY;
    });
    // This will send notification to everyone marked as an approver.
    // This may need to be adjusted in future to only send notification to
    // approvers who are not in approved status.
    approverAssignedNotification(savedReport, currentApproversWithSettings, isResubmission);

    // On resubmission, approvers receive the "revised report" notification (Take action)
    // instead of the standard submitted one.
    if (isResubmission) {
      // A new approval cycle must not reuse an earlier, possibly read notification.
      await archiveApproverApprovedNotifications(savedReport.id);
      await createResubmittedNotificationForApprovers(approversToNotify, savedReport);
    } else {
      await createApproverSubmittedNotification(approversToNotify, savedReport);
    }

    // Exclude the submitting user from collaborator notifications so they are not
    // notified about an action they themselves kicked off.
    const collaboratorsToNotify = (report.activityReportCollaborators || []).filter(
      (c) => c.userId !== userId
    );
    // On resubmission, collaborators receive the "revised report" notification instead of
    // the standard collaborator-submitted one.
    if (isResubmission) {
      await createResubmittedNotificationForCollaborators(collaboratorsToNotify || [], savedReport);
    } else {
      await createCollaboratorSubmittedNotification(collaboratorsToNotify || [], savedReport);
    }

    // Notify creator when a collaborator (not the creator) submits the report
    if (report.author && report.author.id !== userId) {
      // On resubmission, the creator receives the "revised report" notification instead of
      // the standard collaborator-submitted one (TTAHUB-5677).
      if (isResubmission) {
        await createResubmittedNotificationForCreator(report.author.id, savedReport, user.name);
      } else {
        await createCreatorSubmittedNotification(report.author.id, savedReport, user.name);
      }

      const creatorSetting = await userSettingOverridesById(
        report.author.id,
        EMAIL_ACTIONS.CREATOR_REPORT_SUBMITTED_FOR_REVIEW
      );
      if (creatorSetting && creatorSetting.value === USER_SETTINGS.EMAIL.VALUES.IMMEDIATELY) {
        creatorReportSubmittedForReviewNotification(savedReport, report.author, isResubmission);
      }
    }

    // Notify collaborators that the report has been submitted for approval
    if (collaboratorsToNotify.length > 0) {
      const settingsForCollabs = await Promise.all(
        collaboratorsToNotify.map((c) =>
          userSettingOverridesById(c.userId, EMAIL_ACTIONS.COLLABORATOR_REPORT_SUBMITTED_FOR_REVIEW)
        )
      );
      const collabsToNotify = collaboratorsToNotify.filter((_value, index) => {
        if (!settingsForCollabs[index]) return false;
        return settingsForCollabs[index].value === USER_SETTINGS.EMAIL.VALUES.IMMEDIATELY;
      });
      collaboratorReportSubmittedForReviewNotification(
        savedReport,
        collabsToNotify,
        isResubmission
      );
    }

    // Resubmitting resets any needs_action status to null ("pending" status)
    await ActivityReportApprover.update(
      { status: null },
      {
        where: { status: APPROVER_STATUSES.NEEDS_ACTION, activityReportId },
        individualHooks: true,
      }
    );

    // Resubmitting from "needs action" makes the pending needs-action in-app
    // notifications obsolete, so archive them for the report.
    await archiveNeedsActionNotifications(Number(activityReportId));

    // on submit, we should inform the backend that we
    // are no longer editing any goals (since we are submitting)
    await ActivityReportGoal.update(
      {
        isActivelyEdited: false,
      },
      {
        where: { activityReportId },
        individualHooks: true,
      }
    );

    const response = await ActivityReportModel.findByPk(activityReportId, {
      attributes: ['id', 'calculatedStatus'],
      include: [
        {
          model: ActivityReportApprover,
          attributes: ['id', 'status', 'note'],
          as: 'approvers',
          required: false,
          include: [
            {
              model: UserModel,
              as: 'user',
              attributes: ['id', 'name', 'fullName'],
              include: [
                {
                  model: Role,
                  as: 'roles',
                },
              ],
            },
          ],
        },
      ],
    });
    res.json(response);
  } catch (error) {
    await handleErrors(req, res, error, logContext);
  }
}

export async function getActivityRecipients(req, res) {
  const { region } = req.query;
  const targetRegion = parseInt(region, DECIMAL_BASE);
  const activityRecipients = await possibleRecipients(targetRegion);
  res.json(activityRecipients);
}

export async function getActivityRecipientsForExistingReport(req, res) {
  const { activityReportId } = req.params;

  const [report] = await activityReportAndRecipientsById(activityReportId);
  const userId = await currentUserId(req, res);
  const user = await userById(userId);
  const authorization = new ActivityReport(user, report);

  if (!authorization.canGet()) {
    res.sendStatus(403);
    return;
  }

  const targetRegion = parseInt(report.regionId, DECIMAL_BASE);
  const activityRecipients = await possibleRecipients(targetRegion, activityReportId);
  res.json(activityRecipients);
}

/**
 * Retrieve an activity report
 *
 * @param {*} req - request
 * @param {*} res - response
 */
export async function getReport(req, res) {
  const { activityReportId } = req.params;
  const [report, activityRecipients, goalsAndObjectives, objectivesWithoutGoals] =
    await activityReportAndRecipientsById(activityReportId);
  if (!report) {
    res.sendStatus(404);
    return;
  }
  const userId = await currentUserId(req, res);
  const user = await userById(userId);
  const authorization = new ActivityReport(user, report);

  if (!authorization.canGet()) {
    res.sendStatus(403);
    return;
  }
  res.json({
    ...report.dataValues,
    displayId: report.displayId,
    activityRecipients,
    goalsAndObjectives,
    objectivesWithoutGoals,
  });
}

/**
 * Retrieve activity reports
 *
 * @param {*} req - request
 * @param {*} res - response
 */
export async function getReports(req, res) {
  const userId = await currentUserId(req, res);
  const query = await setReadRegions(req.query, userId);
  const reportsWithCount = await activityReports(query, false, userId);
  if (!reportsWithCount) {
    res.sendStatus(404);
  } else {
    res.json(reportsWithCount);
  }
}

/**
 * Retrieve activity reports
 *
 * @param {*} req - request
 * @param {*} res - response
 */
export async function getReportsByManyIds(req, res) {
  try {
    const userId = await currentUserId(req, res);

    const { reportIds, offset, sortBy, sortDir, limit } = req.body;

    // this will return a query with region parameters based
    // on the req user's permissions
    const query = await setReadRegions(
      {
        offset,
        sortBy,
        sortDir,
        limit,
      },
      userId
    );

    const reportsWithCount = await activityReports(query, false, userId, reportIds);
    if (!reportsWithCount) {
      res.sendStatus(404);
    } else {
      res.json(reportsWithCount);
    }
  } catch (err) {
    await handleErrors(req, res, err, logContext);
  }
}

/**
 * Retrieve activity report alerts
 *
 * @param {*} req - request
 * @param {*} res - response
 */
export async function getReportAlerts(req, res) {
  const userId = await currentUserId(req, res);
  const alertsWithCount = await activityReportAlerts(userId, req.query);

  if (!alertsWithCount) {
    res.sendStatus(404);
  } else {
    res.json({
      alertsCount: alertsWithCount.count,
      alerts: alertsWithCount.rows,
      recipients: alertsWithCount.recipients,
    });
  }
}

/**
 * Retrieve activity report alerts
 *
 * @param {*} req - request
 * @param {*} res - response
 */
export async function getReportsForLocalStorageCleanup(req, res) {
  const userId = await currentUserId(req, res);
  const reportsToCleanup = await activityReportsForCleanup(userId);

  if (!reportsToCleanup) {
    res.sendStatus(404);
  } else {
    res.json(reportsToCleanup);
  }
}

/**
 * save an activity report
 *
 * @param {*} req - request
 * @param {*} res - response
 */
export async function saveReport(req, res) {
  try {
    const newReport = pickEditableFields(req.body, ACTIVITY_REPORT_EDITABLE_FIELDS);
    if (!newReport) {
      res.sendStatus(400);
      return;
    }
    const userId = await currentUserId(req, res);
    const { activityReportId } = req.params;
    // Lock before reading, so an overlapping save waits here and then reads fresh data.
    await lockActivityReport(activityReportId);
    const [report, activityRecipients] = await activityReportAndRecipientsById(activityReportId);
    if (!report) {
      res.sendStatus(404);
      return;
    }
    const user = await userById(userId);
    const authorization = new ActivityReport(user, report);
    if (!authorization.canUpdate()) {
      res.sendStatus(403);
      return;
    }

    newReport.lastUpdatedById = userId;

    // we don't want to pass in objectives without goals here, as the format
    // expected for that save function is different than the format expected
    // in saveObjectivesForReport
    const { objectivesWithoutGoals, ...existingReport } = report.dataValues;

    // join the updated report with the model object retrieved from the API
    // since we may not get all fields in the request body
    const savedReport = await createOrUpdate(
      {
        ...existingReport,
        activityRecipients,
        ...newReport,
      },
      report,
      userId
    );

    if (savedReport.activityReportCollaborators) {
      // only include collaborators that aren't already in the report
      const newCollaborators = savedReport.activityReportCollaborators.filter((c) => {
        const oldCollaborators = report.activityReportCollaborators.map((x) => x.user.email);
        return !oldCollaborators.includes(c.user.email);
      });

      const settingsForAllCollabs = await Promise.all(
        newCollaborators.map((c) =>
          userSettingOverridesById(c.userId, USER_SETTINGS.EMAIL.KEYS.COLLABORATOR_ADDED)
        )
      );

      const newCollaboratorsWithSettings = newCollaborators.filter((_value, index) => {
        if (!settingsForAllCollabs[index]) {
          return false;
        }
        return settingsForAllCollabs[index].value === USER_SETTINGS.EMAIL.VALUES.IMMEDIATELY;
      });

      collaboratorAssignedNotification(savedReport, newCollaboratorsWithSettings);

      /*
       * If a user is added as a collaborator and then removed, the notification will persist. The user can click the CTA to clear it. OHS confirmed this shouldn't happen so frequently that we need to conditionally clear the notification if the user is removed as a collaborator.
       * If a user is added as a collaborator and then removed and then added back, a new notification should trigger UNLESS they haven't cleared the original notification.
       * We should not resend notifications if a report is unlocked.
       */
      // send IN-APP notifications to collaborators who were added
      await createNotificationForCollaborators(
        savedReport.activityReportCollaborators,
        savedReport
      );
    }

    res.json(savedReport);
  } catch (error) {
    await handleErrors(req, res, error, logContext);
  }
}

/**
 * create an activity report
 *
 * @param {*} req - request
 * @param {*} res - response
 */
export async function createReport(req, res) {
  try {
    const newReport = pickEditableFields(req.body, [
      ...ACTIVITY_REPORT_EDITABLE_FIELDS,
      ...CREATE_ONLY_REPORT_FIELDS,
    ]);
    if (!newReport) {
      res.sendStatus(400);
      return;
    }
    const userId = await currentUserId(req, res);
    newReport.submissionStatus = REPORT_STATUSES.DRAFT;
    newReport.userId = userId;
    newReport.lastUpdatedById = userId;
    const user = await userById(userId);
    const authorization = new ActivityReport(user, newReport);
    if (!authorization.canCreate()) {
      res.sendStatus(403);
      return;
    }
    // updateCollaboratorRoles(newReport);
    const report = await createOrUpdate(newReport, null, userId);
    if (report.activityReportCollaborators) {
      const collabs = report.activityReportCollaborators;

      const settingsForAllCollabs = await Promise.all(
        collabs.map((c) =>
          userSettingOverridesById(c.userId, USER_SETTINGS.EMAIL.KEYS.COLLABORATOR_ADDED)
        )
      );

      const collabsWithSettings = collabs.filter((_value, index) => {
        if (!settingsForAllCollabs[index]) {
          return false;
        }
        return settingsForAllCollabs[index].value === USER_SETTINGS.EMAIL.VALUES.IMMEDIATELY;
      });
      collaboratorAssignedNotification(report, collabsWithSettings);
    }
    res.json(report);
  } catch (error) {
    await handleErrors(req, res, error, logContext);
  }
}

/**
 * Download activity reports
 *
 * @param {*} req - request
 * @param {*} res - response
 */
export async function downloadReports(req, res) {
  try {
    const userId = await currentUserId(req, res);
    const readRegions = await getUserReadRegions(userId);

    const reports = await getDownloadableActivityReportsByIds(readRegions, req.query);

    const { format = 'json' } = req.query || {};

    if (!reports) {
      res.sendStatus(404);
    } else if (format === 'csv') {
      await sendActivityReportCSV(reports, res);
    } else {
      res.json(reports);
    }
  } catch (error) {
    await handleErrors(req, res, error, logContext);
  }
}

export async function downloadAllReports(req, res) {
  try {
    const userId = await currentUserId(req, res);
    const readRegions = await setReadRegions(req.query, userId);

    const ids = req.query.id || [];

    const reports = await getAllDownloadableActivityReports(
      readRegions['region.in'],
      { ...readRegions, limit: null },
      userId,
      ids
    );

    await sendActivityReportCSV(reports, res);
  } catch (error) {
    await handleErrors(req, res, error, logContext);
  }
}

export async function downloadAllAlerts(req, res) {
  try {
    const userId = await currentUserId(req, res);
    const query = await setReadRegions(req.query, userId);
    const rows = await getAllDownloadableActivityReportAlerts(userId, query);

    await sendActivityReportCSV(rows, res);
  } catch (error) {
    await handleErrors(req, res, error, logContext);
  }
}

// Streams a flat CSV export for selected IDs or the full filtered table. This includes
// AR, Goal, or Objective focused exports. Region policy is re-enforced in the SQL.
export async function downloadActivityReportExport(req, res) {
  let responseStarted = false;
  // Rejects if the client disconnects mid-stream, so a backpressure wait aborts
  // (and the query rolls back) instead of hanging until the idle-in-transaction
  // timeout fires. One 'close' listener, raced each time; the swallowed catch
  // handles the same 'close' that fires on normal completion.
  const disconnected = once(res, 'close').then(() => {
    throw new Error('client disconnected');
  });
  disconnected.catch(() => {});
  try {
    const userId = await currentUserId(req, res);
    const regionIds = await getUserReadRegions(userId);
    const params = { ...req.query, ...req.body };

    await streamActivityReportExportCsv(
      {
        dataSet: params.dataSet,
        reportIds: params.reportIds,
        ...(params.exportAll === true
          ? { filters: await setReadRegions(req.query, userId), userId }
          : {}),
        regionIds,
        sortBy: params.sortBy,
        direction: params.direction,
      },
      {
        onStart: ({ outputName }) => {
          res.writeHead(200, {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="${outputName}.csv"`,
          });
          responseStarted = true;
        },
        onChunk: async (chunk) => {
          if (!res.write(chunk)) {
            await Promise.race([once(res, 'drain'), disconnected]);
          }
        },
      }
    );

    res.end();
  } catch (error) {
    // Response already started: can't send a status, so tear down the socket. A
    // client disconnect leaves res already destroyed - expected teardown, not a
    // failure worth logging.
    if (responseStarted) {
      if (!res.destroyed) {
        logger.error('downloadActivityReportExport stream failed after response started', error);
      }
      res.destroy(error);
      return;
    }
    // Errors that set their own statusCode are deliberate client responses
    // (validation, over-capacity); surface them as-is. Everything else is
    // unexpected and goes through handleErrors as a 500.
    if (error?.statusCode) {
      res.status(error.statusCode).json({ error: error.message });
      return;
    }
    await handleErrors(req, res, error, logContext);
  }
}

export async function setGoalAsActivelyEdited(req, res) {
  try {
    const { activityReportId } = req.params;
    const { goalIds } = req.query;
    const { pageState } = req.body;
    const userId = await currentUserId(req, res);
    const user = await userById(userId);
    const [report] = await activityReportAndRecipientsById(activityReportId);
    const authorization = new ActivityReport(user, report);

    if (!authorization.canUpdate()) {
      res.sendStatus(403);
      return;
    }

    const goals = await setActivityReportGoalAsActivelyEdited(goalIds, activityReportId, pageState);
    res.json(goals);
  } catch (error) {
    await handleErrors(req, res, error, logContext);
  }
}
