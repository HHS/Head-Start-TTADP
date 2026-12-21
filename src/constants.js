const { NOTIFICATION_TYPES, USER_SETTINGS } = require('@ttahub/common');

const FILE_STATUSES = {
  UPLOADING: 'UPLOADING',
  UPLOADED: 'UPLOADED',
  UPLOAD_FAILED: 'UPLOAD_FAILED',
  QUEUED: 'SCANNING_QUEUED',
  QUEUEING_FAILED: 'QUEUEING_FAILED',
  SCANNING: 'SCANNING',
  SCANNING_FAILED: 'SCANNING_FAILED',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
};

const IMPORT_STATUSES = {
  IDENTIFIED: 'IDENTIFIED',
  COLLECTING: 'COLLECTING',
  COLLECTED: 'COLLECTED',
  COLLECTION_FAILED: 'COLLECTION_FAILED',
  PROCESSING: 'PROCESSING',
  PROCESSED: 'PROCESSED',
  PROCESSING_FAILED: 'PROCESSING_FAILED',
};

const IMPORT_DATA_STATUSES = {
  IDENTIFIED: 'IDENTIFIED',
  PROCESSING: 'PROCESSING',
  PROCESSED: 'PROCESSED',
  PROCESSING_FAILED: 'PROCESSING_FAILED',
  WILL_NOT_PROCESS: 'WILL_NOT_PROCESS',
};

const DATE_FORMAT = 'MM/DD/YYYY';

/**
 * The authoritative backend list of date formats a user can type into a form
 * date picker. ControlledDatePicker hands react-hook-form whatever was typed —
 * the USWDS external input passes its raw value straight through, and only a
 * calendar *click* arrives pre-formatted — so anything the frontend's
 * isValidDate accepts can reach the API.
 *
 * Kept identical to frontend/src/utils.js SUPPORTED_DATE_FORMATS, enforced by
 * the parity test in src/constants.test.js rather than by this comment. Also
 * shared with src/lib/safeParse.ts so the parser that writes the dedicated
 * date columns and the route validators cannot disagree.
 *
 * Accepting a format is only half the contract: routes normalize to
 * DATE_FORMAT before the value is stored (see validateDisplayDate in
 * src/routes/events/middleware.ts), because src/scopes/trainingReports/dateUtils.js
 * and src/services/event.ts only understand that one format and silently treat
 * anything else as NULL.
 */
const DISPLAY_DATE_FORMATS = [
  // Slash formats
  'MM/DD/YYYY',
  'M/D/YYYY',
  'M/DD/YYYY',
  'MM/D/YYYY',
  'MM/DD/YY',
  'M/D/YY',
  'M/DD/YY',
  'MM/D/YY',

  // Dash formats
  'YYYY-MM-DD',
  'YYYY-M-D',
  'YYYY-M-DD',
  'YYYY-MM-D',

  // Dot formats
  'M.D.YYYY',
  'MM.D.YYYY',
  'M.DD.YYYY',
  'MM.DD.YYYY',
  'M.D.YY',
  'MM.DD.YY',
];

const REPORTS_PER_PAGE = 10;
// AR eligibility after project end when an inactive grant has no inactivation date.
// Proposed value for TTAHUB-5860; Product must confirm before merge.
const AR_GRANT_END_DATE_GRACE_DAYS = 365;
const RECIPIENTS_PER_PAGE = 12;
const GOALS_PER_PAGE = 5;

const SEARCH_RESULTS_PER_PAGE = 23;

const AUTOMATIC_CREATION = 'Automatic';
const CURATED_CREATION = 'Curated';
const SYSTEM_GENERATED = 'System Generated';
const CREATION_METHOD = {
  AUTOMATIC: AUTOMATIC_CREATION,
  CURATED: CURATED_CREATION,
  SYSTEM_GENERATED,
};

const GOAL_STATUS = {
  DRAFT: 'Draft',
  NOT_STARTED: 'Not Started',
  IN_PROGRESS: 'In Progress',
  SUSPENDED: 'Suspended',
  CLOSED: 'Closed',
};

const GOAL_COLLABORATORS = {
  CREATOR: 'Creator', // The user who creates a goal
  EDITOR: 'Editor', // The user(s) who edits the text of a goal
  LINKER: 'Linker', // The user who links the goal to a report
  UTILIZER: 'Utilizer', // The user who created report and users listed as collaborators on report where goal is used
};

const GRANT_PERSONNEL_ROLES = ['auth_official_contact', 'ceo', 'cfo', 'policy_council', 'director'];

const OBJECTIVE_STATUS = {
  DRAFT: 'Draft',
  NOT_STARTED: 'Not Started',
  IN_PROGRESS: 'In Progress',
  SUSPENDED: 'Suspended',
  COMPLETE: 'Complete',
};

const OBJECTIVE_COLLABORATORS = {
  CREATOR: 'Creator', // The user who creates a objective
  EDITOR: 'Editor', // The user(s) who edits the text of a objective
  LINKER: 'Linker', // The user who links the objective to a report
  UTILIZER: 'Utilizer', // The user who created report and users listed as collaborators on report where objective is used
};

const NEXTSTEP_NOTETYPE = {
  SPECIALIST: 'SPECIALIST',
  RECIPIENT: 'RECIPIENT',
};

const RESOURCE_ACTIONS = {
  GET_METADATA: 'getMetaData',
};

const GROUP_COLLABORATORS = {
  CREATOR: 'Creator',
  CO_OWNER: 'Co-Owner',
  SHARED_WITH: 'SharedWith',
  EDITOR: 'Editor',
};

/**
 * Stored in `UserSettings` table, e.g.:
 * userId: 111, key: 'reportSubmittedForReview', value: 'immediately',
 *
 * The runtime values now live in `@ttahub/common` (see
 * packages/common/src/constants.js) so that TypeScript can derive
 * literal-typed unions from a single source of truth. This file
 * re-imports them above and re-exports them below for backward
 * compatibility with the 200+ existing call sites that read
 * `USER_SETTINGS.EMAIL.*` from `../constants`.
 */
const NOTIFICATION_CONFIGURATION = {
  [NOTIFICATION_TYPES.ACTIVITY_REPORT_COLLABORATOR_ADDED]: {
    textFn: ({ author, recipientName }) =>
      `${author} added you as a Collaborator on their Activity Report for ${recipientName}.`,
    actionable: false,
    linkFn: ({ id }) => `/activity-reports/${id}`,
    linkText: () => 'View AR',
    archiveLabel: () => 'View AR',
    displayId: ({ displayId }) => displayId,
    settingsKey: 'inAppWhenCollaboratorAdded',
  },
  [NOTIFICATION_TYPES.ACTIVITY_REPORT_SUBMITTED_COLLABORATOR]: {
    textFn: ({ author }) => `${author} has submitted an Activity Report for approval.`,
    actionable: false,
    linkFn: ({ id }) => `/activity-reports/${id}`,
    linkText: () => 'View AR',
    archiveLabel: () => 'View AR',
    displayId: ({ displayId }) => displayId,
    settingsKey: 'inAppWhenCollaboratorReportSubmittedForReview',
  },
  [NOTIFICATION_TYPES.ACTIVITY_REPORT_SUBMITTED_CREATOR]: {
    textFn: ({ author }) => `${author} has submitted an Activity Report for approval.`,
    actionable: false,
    linkFn: ({ id }) => `/activity-reports/${id}`,
    linkText: () => 'View AR',
    archiveLabel: () => 'View AR',
    displayId: ({ displayId }) => displayId,
    settingsKey: 'inAppWhenCreatorReportSubmittedForReview',
  },
  [NOTIFICATION_TYPES.ACTIVITY_REPORT_SUBMITTED]: {
    textFn: ({ recipientName }) =>
      `An Activity Report for ${recipientName} has been submitted for approval.`,
    actionable: true,
    linkFn: ({ id }) => `/activity-reports/${id}`,
    linkText: () => 'Take action',
    archiveLabel: () => 'View AR',
    displayId: ({ displayId }) => displayId,
    settingsKey: 'inAppWhenReportSubmittedForReview',
  },
  [NOTIFICATION_TYPES.ACTIVITY_REPORT_NEEDS_ACTION]: {
    textFn: ({ approver, recipientName }) =>
      `${approver} has requested changes to your Activity Report for ${recipientName}.`,
    actionable: true,
    linkFn: ({ id }) => `/activity-reports/${id}`,
    linkText: () => 'Take Action',
    archiveLabel: () => 'View AR',
    displayId: ({ displayId }) => displayId,
    settingsKey: 'inAppWhenChangeRequested',
  },
  [NOTIFICATION_TYPES.ACTIVITY_REPORT_NEEDS_ACTION_COLLABORATOR]: {
    textFn: ({ approver, recipientName }) =>
      `${approver} has requested changes to your Activity Report for ${recipientName}.`,
    actionable: false,
    linkFn: ({ id }) => `/activity-reports/${id}`,
    linkText: () => 'View AR',
    archiveLabel: () => 'View AR',
    displayId: ({ displayId }) => displayId,
    settingsKey: 'inAppWhenChangeRequested',
  },
  [NOTIFICATION_TYPES.ACTIVITY_REPORT_NEEDS_ACTION_APPROVER]: {
    textFn: ({ approver, recipientName }) =>
      `${approver} has requested changes to an Activity Report for ${recipientName}.`,
    actionable: false,
    linkFn: ({ id }) => `/activity-reports/${id}`,
    linkText: () => 'View AR',
    archiveLabel: () => 'View AR',
    displayId: ({ displayId }) => displayId,
    settingsKey: 'inAppWhenChangeRequested',
  },
  [NOTIFICATION_TYPES.ACTIVITY_REPORT_APPROVED]: {
    textFn: ({ approver, recipientName }) =>
      `${approver} has approved your Activity Report for ${recipientName}.`,
    actionable: false,
    linkFn: ({ id }) => `/activity-reports/${id}`,
    linkText: () => 'View AR',
    archiveLabel: () => 'View AR',
    displayId: ({ displayId }) => displayId,
    settingsKey: 'inAppWhenReportApproval',
  },
  [NOTIFICATION_TYPES.ACTIVITY_REPORT_APPROVED_APPROVER]: {
    textFn: ({ approver, recipientName }) =>
      `${approver} has approved an Activity Report for ${recipientName}.`,
    // Actionable ("Take action") only when the receiving approver has neither approved nor
    // marked the report as needs action; once they have done either it is informational
    // ("View AR"). (TTAHUB-5581)
    actionable: ({ hasApproved }) => !hasApproved,
    linkFn: ({ id }) => `/activity-reports/${id}`,
    linkText: ({ hasApproved }) => (hasApproved ? 'View AR' : 'Take action'),
    archiveLabel: () => 'View AR',
    displayId: ({ displayId }) => displayId,
    settingsKey: 'inAppWhenReportApproval',
  },
  [NOTIFICATION_TYPES.ACTIVITY_REPORT_RECIPIENT_REPORT_APPROVED]: {
    textFn: ({ recipientName, displayId }) => `${recipientName} ${displayId} is available to view.`,
    actionable: false,
    linkFn: ({ id }) => `/activity-reports/${id}`,
    linkText: () => 'View AR',
    archiveLabel: () => 'View AR',
    displayId: ({ displayId }) => displayId,
    settingsKey: 'inAppWhenRecipientReportApprovedProgramSpecialist',
  },
  [NOTIFICATION_TYPES.ACTIVITY_REPORT_RESUBMITTED]: {
    textFn: ({ recipientName }) =>
      `A revised Activity Report for ${recipientName} has been submitted for approval.`,
    actionable: false,
    linkFn: ({ id }) => `/activity-reports/${id}`,
    linkText: () => 'View AR',
    archiveLabel: () => 'View AR',
    displayId: ({ displayId }) => displayId,
    settingsKey: 'inAppWhenCollaboratorReportSubmittedForReview',
  },
  [NOTIFICATION_TYPES.ACTIVITY_REPORT_RESUBMITTED_APPROVER]: {
    textFn: ({ recipientName }) =>
      `A revised Activity Report for ${recipientName} has been submitted for approval.`,
    actionable: true,
    linkFn: ({ id }) => `/activity-reports/${id}`,
    linkText: () => 'Take action',
    archiveLabel: () => 'View AR',
    displayId: ({ displayId }) => displayId,
    settingsKey: 'inAppWhenReportSubmittedForReview',
  },
  [NOTIFICATION_TYPES.ACTIVITY_REPORT_RESUBMITTED_CREATOR]: {
    textFn: ({ author }) => `${author} has submitted a revised Activity Report for approval.`,
    actionable: false,
    linkFn: ({ id }) => `/activity-reports/${id}`,
    linkText: () => 'View AR',
    archiveLabel: () => 'View AR',
    displayId: ({ displayId }) => displayId,
    settingsKey: 'inAppWhenCreatorReportSubmittedForReview',
  },
  [NOTIFICATION_TYPES.TRAINING_REPORT_POC_ADDED]: {
    textFn: () => 'You were added as a Regional point of contact on a Training Report.',
    actionable: false,
    linkFn: ({ displayId }) => `/training-report/view/${displayId}`,
    linkText: () => 'View TR',
    archiveLabel: () => 'View TR',
    displayId: ({ displayId }) => displayId,
    settingsKey: 'inAppWhenAddedAsPocTrainingReport',
  },
  [NOTIFICATION_TYPES.TRAINING_REPORT_COLLABORATOR_ADDED]: {
    textFn: ({ author }) => `${author} added you as a Collaborator on their Training Report.`,
    actionable: false,
    linkFn: ({ displayId }) => `/training-report/view/${displayId}`,
    linkText: () => 'View TR',
    archiveLabel: () => 'View TR',
    displayId: ({ displayId }) => displayId,
    settingsKey: 'inAppWhenAddedAsCollaboratorTrainingReport',
  },
  // TR-28a: the Event Creator needs to submit the event details of an imported Training Report
  [NOTIFICATION_TYPES.TRAINING_REPORT_EVENT_IMPORTED]: {
    textFn: () => 'A Training Report is available in the TTA Hub.',
    actionable: true,
    linkFn: ({ displayId }) => `/training-report/${displayId}/event-summary`,
    linkText: () => 'Take action',
    archiveLabel: () => 'View TR',
    // the event details may be submitted, or the event suspended or deleted
    archiveLinkFn: ({ displayId }) => `/training-report/view/${displayId}`,
    displayId: ({ displayId }) => displayId,
    settingsKey: 'inAppWhenEventImportedTrainingReport',
  },
  [NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_SUBMITTED]: {
    textFn: ({ sessionName }) => `Session: ${sessionName} submitted for approval.`,
    actionable: true,
    linkFn: ({ displayId, id }) => `/training-report/${displayId}/session/${id}/review`,
    linkText: () => 'Take action',
    archiveLabel: () => 'View TR',
    // the session it pointed at may have been deleted
    archiveLinkFn: ({ displayId }) => `/training-report/view/${displayId}`,
    displayId: ({ displayId }) => displayId,
    settingsKey: 'inAppWhenSessionReviewRequestedTrainingReport',
  },
  [NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_SUBMITTED_COLLABORATOR]: {
    textFn: ({ sessionName }) => `Session: ${sessionName} submitted for approval.`,
    actionable: false,
    linkFn: ({ displayId }) => `/training-report/view/${displayId}`,
    linkText: () => 'View TR',
    displayId: ({ displayId }) => displayId,
    settingsKey: 'inAppWhenSessionSubmittedCollaboratorTrainingReport',
  },
  // TR-5a: the approver reviews the session again after requesting changes
  [NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_RESUBMITTED]: {
    textFn: ({ sessionName }) =>
      `A revised Training Report session: ${sessionName}, has been submitted for approval.`,
    actionable: true,
    linkFn: ({ displayId, id }) => `/training-report/${displayId}/session/${id}/review`,
    linkText: () => 'Take action',
    archiveLabel: () => 'View TR',
    // the session it pointed at may have been deleted
    archiveLinkFn: ({ displayId }) => `/training-report/view/${displayId}`,
    displayId: ({ displayId }) => displayId,
    settingsKey: 'inAppWhenSessionReviewRequestedTrainingReport',
  },
  // TR-5c and TR-6c link to the Training Report, since the session form sends everyone but the
  // approver there once a session is submitted
  [NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_RESUBMITTED_COLLABORATOR]: {
    textFn: ({ sessionName }) =>
      `A revised Training Report session: ${sessionName}, has been submitted for approval.`,
    actionable: false,
    linkFn: ({ displayId }) => `/training-report/view/${displayId}`,
    linkText: () => 'View TR',
    displayId: ({ displayId }) => displayId,
    settingsKey: 'inAppWhenSessionSubmittedCollaboratorTrainingReport',
  },
  [NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_RESUBMITTED_CREATOR_POC]: {
    textFn: () => 'A revised Training Report has been submitted for approval.',
    actionable: false,
    linkFn: ({ displayId }) => `/training-report/view/${displayId}`,
    linkText: () => 'View TR',
    displayId: ({ displayId }) => displayId,
    settingsKey: 'inAppWhenSessionSubmittedCollaboratorTrainingReport',
  },
  [NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_NEEDS_ACTION]: {
    textFn: ({ approver, sessionName }) =>
      `${approver} has requested changes to session ${sessionName}.`,
    actionable: true,
    linkFn: ({ displayId, id }) => `/training-report/${displayId}/session/${id}/review`,
    linkText: () => 'Take action',
    archiveLabel: () => 'View TR',
    // the archived CTA reads "View TR", and the session it pointed at may have been deleted
    archiveLinkFn: ({ displayId }) => `/training-report/view/${displayId}`,
    displayId: ({ displayId }) => displayId,
    settingsKey: 'inAppWhenSessionChangesRequestedTrainingReport',
  },
  [NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_NEEDS_ACTION_COLLABORATOR]: {
    textFn: ({ approver, sessionName }) =>
      `${approver} has requested changes to session ${sessionName}.`,
    actionable: true,
    linkFn: ({ displayId, id }) => `/training-report/${displayId}/session/${id}/review`,
    linkText: () => 'Take action',
    archiveLabel: () => 'View TR',
    // the session it pointed at may have been deleted
    archiveLinkFn: ({ displayId }) => `/training-report/view/${displayId}`,
    displayId: ({ displayId }) => displayId,
    settingsKey: 'inAppWhenSessionChangesRequestedTrainingReport',
  },
  // TR-4e: the Regional point of contact selects the approver, so they act on the changes too
  [NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_NEEDS_ACTION_POC]: {
    textFn: ({ approver, sessionName }) =>
      `${approver} has requested changes to session ${sessionName}.`,
    actionable: true,
    linkFn: ({ displayId, id }) => `/training-report/${displayId}/session/${id}/review`,
    linkText: () => 'Take action',
    archiveLabel: () => 'View TR',
    // the session it pointed at may have been deleted
    archiveLinkFn: ({ displayId }) => `/training-report/view/${displayId}`,
    displayId: ({ displayId }) => displayId,
    settingsKey: 'inAppWhenSessionChangesRequestedTrainingReport',
  },
  // Misc-1a: one notification per user per recipient/monitoring report. entityId is the
  // DeliveredReview id; the recipient is in the text, so a review that covers several
  // recipients produces one notification for each. (TTAHUB-6003)
  [NOTIFICATION_TYPES.MONITORING_DATA_RECEIVED]: {
    textFn: ({ recipientName }) => `A new monitoring report for ${recipientName} is available.`,
    actionable: false,
    linkFn: ({ recipientId, regionId }) =>
      `/recipient-tta-records/${recipientId}/region/${regionId}/monitoring`,
    linkText: () => 'View details',
    archiveLabel: () => 'View details',
    displayId: () => null,
    settingsKey: 'inAppWhenMonitoringDetailsAdded',
  },
  [NOTIFICATION_TYPES.SYSTEM_PLANNED_OUTAGE]: {
    textFn: ({ date }) => `Planned outage: the TTA Hub will be closed for maintenance from ${date}`,
    actionable: false,
    linkFn: () => null,
    linkText: () => null,
    displayId: () => null,
    settingsKey: 'inAppWhenPlannedOutage',
  },
};

const ADMIN_BROADCASTABLE_NOTIFICATION_TYPES = [
  NOTIFICATION_TYPES.SYSTEM_PLANNED_OUTAGE,
  NOTIFICATION_TYPES.SYSTEM_UNPLANNED_OUTAGE,
];

const ACTIVITY_REPORT_NOTIFICATION_TYPES = [
  NOTIFICATION_TYPES.ACTIVITY_REPORT_COLLABORATOR_ADDED,
  NOTIFICATION_TYPES.ACTIVITY_REPORT_NEEDS_ACTION,
  NOTIFICATION_TYPES.ACTIVITY_REPORT_NEEDS_ACTION_COLLABORATOR,
  NOTIFICATION_TYPES.ACTIVITY_REPORT_NEEDS_ACTION_APPROVER,
  NOTIFICATION_TYPES.ACTIVITY_REPORT_SUBMITTED,
  NOTIFICATION_TYPES.ACTIVITY_REPORT_SUBMITTED_COLLABORATOR,
  NOTIFICATION_TYPES.ACTIVITY_REPORT_SUBMITTED_CREATOR,
  NOTIFICATION_TYPES.ACTIVITY_REPORT_APPROVED,
  NOTIFICATION_TYPES.ACTIVITY_REPORT_APPROVED_APPROVER,
  NOTIFICATION_TYPES.ACTIVITY_REPORT_RECIPIENT_REPORT_APPROVED,
  NOTIFICATION_TYPES.ACTIVITY_REPORT_RESUBMITTED,
  NOTIFICATION_TYPES.ACTIVITY_REPORT_RESUBMITTED_APPROVER,
  NOTIFICATION_TYPES.ACTIVITY_REPORT_RESUBMITTED_CREATOR,
];

const EMAIL_ACTIONS = {
  COLLABORATOR_ADDED: 'collaboratorAssigned',
  NEEDS_ACTION: 'changesRequested',
  SUBMITTED: 'approverAssigned',
  APPROVED: 'reportApproved',
  APPROVER_APPROVED: 'approverReportApproved',
  COLLABORATOR_DIGEST: 'collaboratorDigest',
  NEEDS_ACTION_DIGEST: 'changesRequestedDigest',
  SUBMITTED_DIGEST: 'approverAssignedDigest',
  APPROVED_DIGEST: 'reportApprovedDigest',
  RECIPIENT_REPORT_APPROVED: 'recipientReportApproved',
  RECIPIENT_REPORT_APPROVED_DIGEST: 'recipientReportApprovedDigest',
  TRAINING_REPORT_COLLABORATOR_ADDED: 'trainingReportCollaboratorAdded',
  TRAINING_REPORT_SESSION_CREATED: 'trainingReportSessionCreated',
  TRAINING_REPORT_SESSION_SUBMITTED: 'trainingReportSessionSubmitted',
  TRAINING_REPORT_SESSION_NEEDS_ACTION: 'trainingReportSessionNeedsAction',
  TRAINING_REPORT_EVENT_COMPLETED: 'trainingReportEventCompleted',
  TRAINING_REPORT_TASK_DUE: 'trainingReportTaskDueNotifications',
  TRAINING_REPORT_EVENT_IMPORTED: 'trainingReportEventImported',
  TRAINING_REPORT_POC_ADDED: 'trainingReportPocAdded',
  TRAINING_REPORT_POC_ADDED_DIGEST: 'trainingReportPocAddedDigest',
  TRAINING_REPORT_COLLABORATOR_ADDED_DIGEST: 'trainingReportCollaboratorAddedDigest',
  TRAINING_REPORT_SESSION_SUBMITTED_DIGEST: 'trainingReportSessionSubmittedDigest',
  TRAINING_REPORT_EVENT_IMPORTED_DIGEST: 'trainingReportEventImportedDigest',
  TRAINING_REPORT_SESSION_NEEDS_ACTION_DIGEST: 'trainingReportSessionNeedsActionDigest',
  COLLABORATOR_REPORT_SUBMITTED_FOR_REVIEW: 'emailWhenCollaboratorReportSubmittedForReview',
  COLLABORATOR_REPORT_SUBMITTED_FOR_REVIEW_DIGEST: 'collaboratorReportSubmittedForReviewDigest',
  CREATOR_REPORT_SUBMITTED_FOR_REVIEW: 'emailWhenCreatorReportSubmittedForReview',
  CREATOR_REPORT_SUBMITTED_FOR_REVIEW_DIGEST: 'creatorReportSubmittedForReviewDigest',
  COLLAB_REPORT_SUBMITTED_FOR_REVIEW: 'emailWhenCollabReportSubmittedForReview',
  COLLABORATION_REPORT_SUBMITTED_FOR_REVIEW: 'emailWhenCollaborationReportSubmittedForReview',
  COLLABORATION_REPORT_COLLABORATOR_SUBMITTED: 'emailWhenCollaborationReportCollaboratorSubmitted',
  COLLABORATION_CHANGE_REQUESTED: 'emailWhenCollaborationChangeRequested',
  COLLABORATION_REPORT_APPROVED: 'emailWhenCollaborationReportApproved',
  ADDED_AS_COLLABORATION_COLLABORATOR: 'emailWhenAddedAsCollaborationCollaborator',
  ADDED_AS_TTA_STAFF_COMM_LOG: 'emailWhenAddedAsTTAStaffCommLog',
  ADDED_AS_RECIPIENT_COMM_LOG: 'emailWhenAddedAsRecipientCommLog',
  ADDED_AS_POC_TRAINING_REPORT: 'emailWhenAddedAsPocTrainingReport',
  ADDED_AS_COLLABORATOR_TRAINING_REPORT: 'emailWhenAddedAsCollaboratorTrainingReport',
  SESSION_SUBMITTED_COLLABORATOR_TRAINING_REPORT:
    'emailWhenSessionSubmittedCollaboratorTrainingReport',
  SESSION_REVIEW_REQUESTED_TRAINING_REPORT: 'emailWhenSessionReviewRequestedTrainingReport',
  SESSION_CHANGES_REQUESTED_TRAINING_REPORT: 'emailWhenSessionChangesRequestedTrainingReport',
  EVENT_IMPORTED_TRAINING_REPORT: 'emailWhenEventImportedTrainingReport',
  SESSION_DETAILS_20_DAYS_CREATOR_COLLABORATOR: 'emailWhenSessionDetails20DaysCreatorCollaborator',
  // Retired: Regional POCs now share SESSION_DETAILS_20_DAYS_CREATOR_COLLABORATOR. Kept because
  // the 20260625133410 settings migration throws if an email key it seeds is missing from here.
  SESSION_DETAILS_20_DAYS_POC: 'emailWhenSessionDetails20DaysPoc',
  NO_SESSIONS_CREATOR_COLLABORATOR: 'emailWhenNoSessionsCreatorCollaborator',
  NO_SESSIONS_POC: 'emailWhenNoSessionsPoc',
  EVENT_DETAILS_20_DAYS_CREATOR_COLLABORATOR: 'emailWhenEventDetails20DaysCreatorCollaborator',
  EVENT_NOT_COMPLETED: 'emailWhenEventNotCompleted',
  PLANNED_OUTAGE: 'emailWhenPlannedOutage',
  UNPLANNED_OUTAGE: 'emailWhenUnplannedOutage',
  MONITORING_DETAILS_ADDED: 'emailWhenMonitoringDetailsAdded',
  MONITORING_DETAILS_ADDED_DIGEST: 'monitoringDetailsAddedDigest',
  ADDED_AS_CO_OWNER: 'emailWhenAddedAsCoOwner',
  SHARED_MY_GROUP: 'emailWhenSharedMyGroup',
};

const EMAIL_NOTIFICATION_SETTING_KEYS = Array.from(
  new Set([
    ...Object.values(USER_SETTINGS.EMAIL.KEYS),
    ...Object.values(EMAIL_ACTIONS).filter(
      (action) =>
        action.startsWith('emailWhen') && action !== EMAIL_ACTIONS.SESSION_DETAILS_20_DAYS_POC
    ),
  ])
);

const IN_APP_NOTIFICATION_SETTING_KEYS = [
  'inAppWhenReportSubmittedForReview',
  'inAppWhenChangeRequested',
  'inAppWhenReportApproval',
  'inAppWhenAppointedCollaborator',
  'inAppWhenRecipientReportApprovedProgramSpecialist',
  'inAppWhenCollaboratorReportSubmittedForReview',
  'inAppWhenCreatorReportSubmittedForReview',
  'inAppWhenCollabReportSubmittedForReview',
  'inAppWhenCollaborationReportSubmittedForReview',
  'inAppWhenCollaborationReportCollaboratorSubmitted',
  'inAppWhenCollaborationChangeRequested',
  'inAppWhenCollaborationReportApproved',
  'inAppWhenAddedAsCollaborationCollaborator',
  'inAppWhenAddedAsTTAStaffCommLog',
  'inAppWhenAddedAsRecipientCommLog',
  'inAppWhenAddedAsPocTrainingReport',
  'inAppWhenAddedAsCollaboratorTrainingReport',
  'inAppWhenSessionSubmittedCollaboratorTrainingReport',
  'inAppWhenSessionReviewRequestedTrainingReport',
  'inAppWhenSessionChangesRequestedTrainingReport',
  'inAppWhenEventImportedTrainingReport',
  'inAppWhenSessionDetails20DaysCreatorCollaborator',
  'inAppWhenNoSessionsCreatorCollaborator',
  'inAppWhenNoSessionsPoc',
  'inAppWhenEventDetails20DaysCreatorCollaborator',
  'inAppWhenEventNotCompleted',
  'inAppWhenPlannedOutage',
  'inAppWhenUnplannedOutage',
  'inAppWhenMonitoringDetailsAdded',
  'inAppWhenAddedAsCoOwner',
  'inAppWhenSharedMyGroup',
];

const S3_ACTIONS = {
  DELETE_FILE: 'deleteFile',
};

const EMAIL_DIGEST_FREQ = {
  DAILY: 'today',
  WEEKLY: 'this week',
  MONTHLY: 'this month',
};

const DIGEST_SUBJECT_FREQ = {
  DAILY: 'daily',
  WEEKLY: 'weekly',
  MONTHLY: 'monthly',
};

const PROMPT_FIELD_TYPE = {
  MULTISELECT: 'multiselect',
};

const SOURCE_FIELD = {
  REPORT: {
    NONECLKC: 'nonECLKCResourcesUsed',
    ECLKC: 'ECLKCResourcesUsed',
    CONTEXT: 'context',
    NOTES: 'additionalNotes',
    RESOURCE: 'resource',
  },
  NEXTSTEPS: {
    NOTE: 'note',
    RESOURCE: 'resource',
  },
  GOAL: {
    NAME: 'name',
    TIMEFRAME: 'timeframe',
    RESOURCE: 'resource',
  },
  GOALTEMPLATE: {
    NAME: 'name',
    RESOURCE: 'resource',
  },
  REPORTGOAL: {
    NAME: 'name',
    TIMEFRAME: 'timeframe',
    RESOURCE: 'resource',
  },
  OBJECTIVE: {
    TITLE: 'title',
    RESOURCE: 'resource',
  },
  OBJECTIVETEMPLATE: {
    TITLE: 'title',
    RESOURCE: 'resource',
  },
  REPORTOBJECTIVE: {
    TITLE: 'title',
    TTAPROVIDED: 'ttaProvided',
    RESOURCE: 'resource',
  },
};

const RESOURCE_DOMAIN = {
  HEAD_START: 'headstart.gov',
};

const GRANT_INACTIVATION_REASONS = {
  REPLACED: 'Replaced',
  TERMINATED: 'Terminated',
  RELINQUISHED: 'Relinquished',
  UNKNOWN: 'Unknown',
};

const MAINTENANCE_TYPE = {
  VACUUM_ANALYZE: 'VACUUM ANALYZE',
  REINDEX: 'REINDEX',
  VACUUM_TABLES: 'VACUUM TABLES',
  REINDEX_TABLES: 'REINDEX TABLES',
  DAILY_DB_MAINTENANCE: 'DAILY DB MAINTENANCE',
  CORRECT_AR_FLAGS: 'CORRECT AR FLAGS',
  CLEAR_MAINTENANCE_LOGS: 'CLEAR MAINTENANCE LOGS',
  IMPORT_DOWNLOAD: 'IMPORT_DOWNLOAD',
  IMPORT_PROCESS: 'IMPORT_PROCESS',
};

// Adding a flag needs no migration. When removing one, add a migration that calls
// removeUsersFlags (src/lib/migration.js) so existing users don't fail model validation.
const FEATURE_FLAGS = [
  'quality_assurance_dashboard',
  'actionable_notifications',
  'recipient_tta_request',
  'feedback_survey',
];

const MAINTENANCE_CATEGORY = {
  DB: 'DB',
  MAINTENANCE: 'MAINTENANCE',
  IMPORT: 'IMPORT',
};

const GOAL_CREATED_VIA = [
  'imported',
  'activityReport',
  'rtr',
  'admin',
  'monitoring',
  'merge',
  'ttaRequest',
];

const FEI_PROD_GOAL_TEMPLATE_ID = 19017;
const CLASS_MONITORING_PROD_GOAL_TEMPLATE_ID = 18172;

const COMMUNICATION_LOG_LIMIT_MAX = 1000;

const SORT_DIR = {
  ASC: 'ASC',
  DESC: 'DESC',
};

const REGIONS = ['Northeast', 'Midwest', 'West', 'AIAN', 'Southeast', 'Southwest'];

const VALIDATION_RUN_STATUS = {
  STARTED: 'started',
  SUCCESS: 'success',
  FAILURE: 'failure',
};

const VALIDATION_PROCESS = {
  // post-refresh, non-blocking: time series + observations + threshold alerts
  MONITORING_POST_REFRESH: 'monitoring_post_refresh',
  // pre-refresh gate: critical-capable checks that can block the fact-table refresh
  MONITORING_GATE: 'monitoring_gate',
};

const VALIDATION_ALERT_SEVERITY = {
  // Worth the team looking into when there's time; posted to a team-only Slack
  // channel, never the customer-facing mirror or the urgent-alerts channel.
  TEAM_NOTIFICATION: 'team_notification',
  // Drives immediate action; posted to the urgent-alerts channel (and its
  // customer-facing mirror, when enabled).
  ALERT: 'alert',
  // Can block the pre-refresh gate.
  CRITICAL: 'critical',
};

// Pages that can host a feedback survey; keys are the pageId each page passes to <FeedbackSurvey>
// Every main nav page, in nav order. Ids are stored with surveys and responses, so never rename one.
const FEEDBACK_SURVEY_PAGES = {
  home: 'Home',
  'activity-reports-landing': 'Activity reports',
  'collaboration-reports-landing': 'Collaboration reports',
  'communication-log': 'Communication log',
  'training-reports': 'Training reports',
  'tta-requests': 'TTA requests',
  'goal-dashboard': 'Goal dashboard',
  'qa-dashboard': 'QA dashboard',
  'regional-dashboard': 'Regional dashboard',
  'resources-dashboard': 'Resource dashboard',
  'recipient-tta-records': 'Recipient TTA records',
};

const FEEDBACK_SURVEY_STATUSES = {
  ACTIVE: 'active',
  CLOSED: 'closed',
};
// Path HSES redirects back to after login; must match the registered redirect URI.
const OAUTH2_CALLBACK_PATH = '/oauth2-client/login/oauth2/code/';

module.exports = {
  OAUTH2_CALLBACK_PATH,
  AR_GRANT_END_DATE_GRACE_DAYS,
  FEI_PROD_GOAL_TEMPLATE_ID,
  CLASS_MONITORING_PROD_GOAL_TEMPLATE_ID,
  FILE_STATUSES,
  IMPORT_STATUSES,
  IMPORT_DATA_STATUSES,
  DATE_FORMAT,
  DISPLAY_DATE_FORMATS,
  REPORTS_PER_PAGE,
  RECIPIENTS_PER_PAGE,
  GOALS_PER_PAGE,
  GOAL_CREATED_VIA,
  SEARCH_RESULTS_PER_PAGE,
  AUTOMATIC_CREATION,
  CURATED_CREATION,
  CREATION_METHOD,
  GOAL_STATUS,
  GOAL_COLLABORATORS,
  GRANT_PERSONNEL_ROLES,
  OBJECTIVE_STATUS,
  OBJECTIVE_COLLABORATORS,
  GROUP_COLLABORATORS,
  NEXTSTEP_NOTETYPE,
  RESOURCE_ACTIONS,
  USER_SETTINGS,
  NOTIFICATION_TYPES,
  ACTIVITY_REPORT_NOTIFICATION_TYPES,
  NOTIFICATION_CONFIGURATION,
  ADMIN_BROADCASTABLE_NOTIFICATION_TYPES,
  EMAIL_ACTIONS,
  EMAIL_NOTIFICATION_SETTING_KEYS,
  IN_APP_NOTIFICATION_SETTING_KEYS,
  S3_ACTIONS,
  EMAIL_DIGEST_FREQ,
  DIGEST_SUBJECT_FREQ,
  PROMPT_FIELD_TYPE,
  SOURCE_FIELD,
  RESOURCE_DOMAIN,
  GRANT_INACTIVATION_REASONS,
  MAINTENANCE_TYPE,
  MAINTENANCE_CATEGORY,
  FEATURE_FLAGS,
  SORT_DIR,
  COMMUNICATION_LOG_LIMIT_MAX,
  REGIONS,
  VALIDATION_RUN_STATUS,
  VALIDATION_PROCESS,
  VALIDATION_ALERT_SEVERITY,
  FEEDBACK_SURVEY_PAGES,
  FEEDBACK_SURVEY_STATUSES,
};
