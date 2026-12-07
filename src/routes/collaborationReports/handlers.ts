import { APPROVER_STATUSES, REPORT_STATUSES } from '@ttahub/common';
import stringify from 'csv-stringify/lib/sync';
import type { Request, Response } from 'express';
import { BAD_REQUEST, FORBIDDEN, NO_CONTENT, NOT_FOUND } from 'http-codes';
import { USER_SETTINGS } from '../../constants';
import handleErrors from '../../lib/apiErrorHandler';
import {
  COLLAB_REPORT_EDITABLE_FIELDS,
  CREATE_ONLY_REPORT_FIELDS,
  pickEditableFields,
} from '../../lib/editableReportFields';
import { collaboratorAssignedNotification } from '../../lib/mailer';
import { collabReportToCsvRecord } from '../../lib/transform';
import db from '../../models';
import CollabReportPolicy from '../../policies/collabReport';
import { setReadRegions } from '../../services/accessValidation';
import { upsertApprover } from '../../services/collabReportApprovers';
import {
  collabReportById,
  createOrUpdateReport,
  deleteReport,
  getCSVReports,
  getReports as getReportsService,
  lockCollabReport,
  resetReportToDraft,
} from '../../services/collabReports';
import { currentUserId } from '../../services/currentUser';
import { userSettingOverridesById } from '../../services/userSettings';
import { userById } from '../../services/users';

const { CollabReportApprover } = db;

const namespace = 'SERVICE:COLLAB_REPORTS';

const logContext = {
  namespace,
};

export async function getReport(req: Request, res: Response) {
  const { collabReportId } = req.params;
  const report = await collabReportById(collabReportId);

  if (!report) {
    res.sendStatus(NOT_FOUND);
    return;
  }

  const userId = await currentUserId(req, res);
  const user = await userById(userId);
  const authorization = new CollabReportPolicy(user, report);

  if (!authorization.canGet()) {
    res.sendStatus(FORBIDDEN);
    return;
  }

  // abandoned use of ...dataValues
  // using toJSON preserves virtual fields
  res.json(report.toJSON());
}

export async function getReports(req: Request, res: Response) {
  try {
    // get the current user ID from the request
    const userId = await currentUserId(req, res);
    // filter the query so that only regions the user has permission
    // to are included
    const query = await setReadRegions(req.query, userId);
    // the query here may contain additional filter information
    // so we expect the collab reports to have a full filter suite
    const reportPayload = await getReportsService(query);
    // reportPayload will be an object like:
    // - { count: number, rows: CollabReport[] }
    // if no reports are found, it'll just be:
    // - { count: 0, rows: [] }
    // so there's no reason to 404 or die here
    res.json(reportPayload);
  } catch (err) {
    await handleErrors(req, res, err, logContext);
  }
}

export async function getAlerts(req: Request, res: Response) {
  try {
    // get the current user ID from the request
    const userId = await currentUserId(req, res);
    // filter the query so that only regions the user has permission
    // to are included
    const query = await setReadRegions(req.query, userId);
    // the query here may contain additional filter information
    // so we expect the collab reports to have a full filter suite

    const reportPayload = await getReportsService({
      ...query,
      limit: 'all',
      status: [REPORT_STATUSES.DRAFT, REPORT_STATUSES.SUBMITTED, REPORT_STATUSES.NEEDS_ACTION],
      userId,
    });
    // reportPayload will be an object like:
    // - { count: number, rows: CollabReport[] }
    // if no reports are found, it'll just be:
    // - { count: 0, rows: [] }
    // so there's no reason to 404 or die here
    res.json(reportPayload);
  } catch (err) {
    await handleErrors(req, res, err, logContext);
  }
}

export async function sendCollabReportCSV(reports, res) {
  const csvRows = await Promise.all(reports.map((r) => collabReportToCsvRecord(r)));

  // base options
  let options = {
    header: true,
    quoted: true,
    quoted_empty: true,
    columns: [],
  };

  if (csvRows.length > 0) {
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
          header: 'Managers',
        },
        {
          key: 'createdAt',
          header: 'Date created',
        },
        {
          key: 'submittedAt',
          header: 'Date submitted',
        },
        {
          key: 'approvedAt',
          header: 'Date approved',
        },
        {
          key: 'name',
          header: 'Activity name',
        },
        {
          key: 'startDate',
          header: 'Activity start date',
        },
        {
          key: 'endDate',
          header: 'Activity end date',
        },
        {
          key: 'duration',
          header: 'Duration',
        },
        {
          key: 'purpose',
          header: 'Activity purpose',
        },
        {
          key: 'activityType',
          header: 'Activity type',
        },
        {
          key: 'statesInvolved',
          header: 'States involved',
        },
        {
          key: 'method',
          header: 'Activity method',
        },
        {
          key: 'description',
          header: 'Activity description',
        },
        {
          key: 'participants',
          header: 'Participants',
        },
        {
          key: 'dataUsed',
          header: 'Data collected/shared',
        },
        {
          key: 'reportGoals',
          header: 'Supporting goals',
        },
        {
          key: 'steps',
          header: 'Next steps',
        },
        {
          key: 'stepsCompleteDate',
          header: 'Anticipated completion',
        },
      ],
    };
  }

  const csvData = stringify(csvRows, options);

  res.attachment('collaboration-reports.csv');
  res.send(`\ufeff${csvData}`);
}

/**
 * Download activity reports
 *
 * @param {*} req - request
 * @param {*} res - response
 */
export async function downloadReports(req: Request, res: Response) {
  try {
    // get the current user ID from the request
    const userId = await currentUserId(req, res);
    // filter the query so that only regions the user has permission
    // to are included
    const query = await setReadRegions(req.query, userId);
    // the query here may contain additional filter information
    // so we expect the collab reports to have a full filter suite
    const reportPayload = await getCSVReports(query);

    await sendCollabReportCSV(reportPayload, res);
  } catch (error) {
    await handleErrors(req, res, error, logContext);
  }
}

export async function saveReport(req: Request, res: Response) {
  try {
    const newReport = pickEditableFields(req.body, COLLAB_REPORT_EDITABLE_FIELDS);
    if (!newReport) {
      res.sendStatus(BAD_REQUEST);
      return;
    }

    // Make sure there's an old report to update
    const userId = await currentUserId(req, res);
    const { collabReportId } = req.params;
    const existingReport = await collabReportById(collabReportId);
    if (!existingReport) {
      res.sendStatus(NOT_FOUND);
      return;
    }

    // Make sure the current user is authorized to update the report
    const user = await userById(userId);
    const authorization = new CollabReportPolicy(user, existingReport);
    if (!authorization.canUpdate()) {
      res.sendStatus(FORBIDDEN);
      return;
    }

    // Record who's making the change
    newReport.lastUpdatedById = userId;

    // Merge the updated report with the old
    const savedReport = await createOrUpdateReport(
      {
        ...existingReport,
        ...newReport,
      },
      existingReport
    );

    res.json(savedReport);
    return;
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
export async function softDeleteReport(req: Request, res: Response) {
  try {
    const { collabReportId } = req.params;

    const report = await collabReportById(collabReportId);

    if (!report) {
      res.sendStatus(NOT_FOUND);
      return;
    }

    const userId = await currentUserId(req, res);
    const user = await userById(userId);
    const authorization = new CollabReportPolicy(user, report);

    if (!authorization.canDelete()) {
      res.sendStatus(FORBIDDEN);
      return;
    }

    await deleteReport(report);
    res.sendStatus(NO_CONTENT);
  } catch (error) {
    await handleErrors(req, res, error, logContext);
  }
}

export async function submitReport(req: Request, res: Response) {
  try {
    // Check report existence
    const userId = await currentUserId(req, res);
    const { collabReportId } = req.params;
    const existingReport = await collabReportById(collabReportId);
    if (!existingReport) {
      res.sendStatus(NOT_FOUND);
      return;
    }

    // Make sure the current user is authorized to update the report
    const user = await userById(userId);
    const authorization = new CollabReportPolicy(user, existingReport);
    if (!authorization.canUpdate()) {
      res.sendStatus(FORBIDDEN);
      return;
    }

    const newReport = {
      lastUpdatedById: userId,
      submittedAt: new Date(),
      submissionStatus: REPORT_STATUSES.SUBMITTED,
      calculatedStatus: REPORT_STATUSES.SUBMITTED,
      approvers: req.body.approvers,
    };

    // Merge the updated report with the old
    const savedReport = await createOrUpdateReport(
      {
        ...existingReport,
        ...newReport,
      },
      existingReport
    );

    // Resubmitting resets any needs_action status to null ("pending" status)
    // unless we're adding new approvers
    const newApprovers = (newReport.approvers || []).map((a) => a.user?.id);
    const oldApprovers = (existingReport.approvers || []).map((a) => a.user?.id);
    const oldSet = new Set(oldApprovers.filter((id) => id != null));
    const additions = newApprovers.filter((id) => id != null && !oldSet.has(id));

    if (additions.length === 0) {
      await CollabReportApprover.update(
        { status: null },
        {
          where: { status: APPROVER_STATUSES.NEEDS_ACTION, collabReportId },
          individualHooks: true,
        }
      );
    }

    res.json(savedReport);
  } catch (error) {
    await handleErrors(req, res, error, logContext);
  }
}

/**
 * Review a report, setting Approver status to approved or needs action
 *
 * @param {*} req - request
 * @param {*} res - response
 */
export async function reviewReport(req: Request, res: Response) {
  try {
    const { collabReportId } = req.params;
    const { status, note } = req.body;
    const userId = await currentUserId(req, res);

    const existingReport = await collabReportById(collabReportId);
    if (!existingReport) {
      res.sendStatus(NOT_FOUND);
      return;
    }

    // Make sure the current user is authorized to update the report
    const user = await userById(userId);
    const authorization = new CollabReportPolicy(user, existingReport);
    if (!authorization.canReview()) {
      res.sendStatus(FORBIDDEN);
      return;
    }

    const savedApprover = await upsertApprover({
      status,
      note,
      collabReportId,
      userId,
    });

    // TODO: send notifications in a future ticket

    res.json(savedApprover);
  } catch (error) {
    await handleErrors(req, res, error, logContext);
  }
}

export async function createReport(req: Request, res: Response) {
  try {
    const newReport = pickEditableFields(req.body, [
      ...COLLAB_REPORT_EDITABLE_FIELDS,
      ...CREATE_ONLY_REPORT_FIELDS,
    ]);
    if (!newReport) {
      res.sendStatus(BAD_REQUEST);
      return;
    }
    const userId = await currentUserId(req, res);
    newReport.submissionStatus = REPORT_STATUSES.DRAFT;
    // No model hook sets this for collaboration reports, and the client value is dropped
    newReport.calculatedStatus = REPORT_STATUSES.DRAFT;
    newReport.userId = userId;
    newReport.lastUpdatedById = userId;
    const user = await userById(userId);
    const authorization = new CollabReportPolicy(user, newReport);
    if (!authorization.canCreate()) {
      res.sendStatus(FORBIDDEN);
      return;
    }
    const report = await createOrUpdateReport(newReport, null);
    if (report.collabReportSpecialists) {
      const collabs = report.collabReportSpecialists;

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

export async function resetToDraft(req: Request, res: Response) {
  try {
    const { collabReportId } = req.params;
    // Lock before reading, so a concurrent approval can't land between the status check and the reset
    await lockCollabReport(collabReportId);
    const report = await collabReportById(collabReportId);

    if (!report) {
      res.sendStatus(NOT_FOUND);
      return;
    }

    const userId = await currentUserId(req, res);
    const user = await userById(userId);
    const authorization = new CollabReportPolicy(user, report);

    if (!authorization.canAdminReset()) {
      res.sendStatus(FORBIDDEN);
      return;
    }

    const savedReport = await resetReportToDraft(report);
    res.json(savedReport.toJSON());
  } catch (error) {
    await handleErrors(req, res, error, logContext);
  }
}

export async function unlockReport(req: Request, res: Response) {
  try {
    const { collabReportId } = req.params;
    const report = await collabReportById(collabReportId);

    if (!report) {
      res.sendStatus(NOT_FOUND);
      return;
    }

    const userId = await currentUserId(req, res);
    const user = await userById(userId);
    const authorization = new CollabReportPolicy(user, report);

    if (!authorization.canUnlock()) {
      res.sendStatus(FORBIDDEN);
      return;
    }

    // Unlocking resets all Approving Managers to NEEDS_ACTION status
    // Calculated status is updated in the hook
    await CollabReportApprover.update(
      { status: APPROVER_STATUSES.NEEDS_ACTION },
      {
        where: { collabReportId },
        individualHooks: true,
      }
    );

    res.sendStatus(NO_CONTENT);
  } catch (error) {
    await handleErrors(req, res, error, logContext);
  }
}
